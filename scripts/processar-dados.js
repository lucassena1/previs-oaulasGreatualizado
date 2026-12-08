// Regras de negócio aplicadas durante o build.
// Transforma as planilhas das pastas public/ em um único dados.json compacto.
// As regras são as mesmas que o painel aplicava no navegador; a diferença é
// que agora o trabalho é feito uma vez só, no deploy.

import fs from 'node:fs';
import path from 'node:path';
import { abrirXlsx, lerCsv, decodificarTexto } from './leitor-planilhas.js';

export const CONFIG = {
  gre: '21ª GRE',
  // Turmas dos anexos aparecem dentro da planilha do CETI Florestan Fernandes.
  anexos: [
    { marcador: 'ARTHURMEDEIROSCARNEIRO', nome: 'ANEXO ARTHUR MEDEIROS CARNEIRO' },
    { marcador: 'AREOLINOLEONCIODASILVA', nome: 'ANEXO AREOLINO LEONCIO DA SILVA' }
  ],
  sede: { marcador: 'FLORESTANFERNANDES', nome: 'CETI PROFESSOR FLORESTAN FERNANDES' },
  // Turmas de EJA e Alfabetiza com este percentual ou mais são consideradas concluídas.
  percentualConcluida: 99.5,
  // Metas iniciais do painel (cada pessoa pode ajustar as suas na tela, em "Metas").
  metasPadrao: { regular: 93, eja: 85 },
  fusoHorario: 'America/Sao_Paulo'
};

/* ------------------------------------------------------------ utilitários */

export function norm(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function slug(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
}

function numero(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  let s = String(v).trim().replace(/\s|%/g, '');
  const ponto = s.lastIndexOf('.'), virgula = s.lastIndexOf(',');
  if (ponto >= 0 && virgula >= 0) {
    // "1.234,5" (padrão brasileiro) ou "1,234.5"
    s = virgula > ponto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (virgula >= 0) {
    s = (s.match(/,/g).length > 1) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (ponto >= 0 && s.match(/\./g).length > 1) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

const r2 = n => Math.round(n * 100) / 100;
const r3 = n => Math.round(n * 1000) / 1000;

function apenasDigitos(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v)) : '';
  return String(v).replace(/\D/g, '');
}

/** Cria um leitor de linhas por nome de coluna (sem depender de acentos/maiúsculas). */
function colunas(cabecalho) {
  const mapa = new Map();
  (cabecalho || []).forEach((h, i) => { const k = norm(h); if (k && !mapa.has(k)) mapa.set(k, i); });
  return {
    tem: nome => mapa.has(norm(nome)),
    indice: nome => mapa.get(norm(nome)),
    // Primeiro valor não vazio entre os nomes possíveis (0 é um valor válido).
    valor(linha, nomes) {
      for (const n of nomes) {
        const i = mapa.get(norm(n));
        if (i === undefined) continue;
        const v = linha[i];
        if (v !== undefined && v !== null && v !== '') return v;
      }
      return '';
    }
  };
}

export function ehAlfabetiza(nome) { return norm(nome).includes('ALFABETIZA'); }
export function ehEJA(nome) {
  const n = norm(nome);
  return !ehAlfabetiza(nome) && (n.includes('EJA') || n.includes('MODULO') || n.includes('ETAPA'));
}
export function modalidade(nome) { return ehAlfabetiza(nome) ? 'alfabetiza' : ehEJA(nome) ? 'eja' : 'regular'; }

function detectarAnexo(texto) {
  const n = norm(texto);
  for (const a of CONFIG.anexos) if (n.includes(a.marcador)) return a.nome;
  if (n.includes(CONFIG.sede.marcador)) return CONFIG.sede.nome;
  return '';
}

function listarArquivos(pasta, extensoes) {
  if (!fs.existsSync(pasta)) return [];
  return fs.readdirSync(pasta)
    .filter(f => !f.startsWith('.') && !f.startsWith('~$') && extensoes.some(e => f.toLowerCase().endsWith(e)))
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/* ------------------------------------------------------------ escolas */

const COL = {
  disciplina: ['Disciplina', 'DISCIPLINA', 'Componente'],
  escola: ['Escola', 'ESCOLA'],
  turma: ['Turma', 'TURMA', 'Nome Turma', 'NOME TURMA'],
  idTurma: ['idturma', 'IDTURMA', 'Código turma', 'Codigo Turma'],
  inep: ['inepEscola', 'INEP', 'INEP ESCOLA'],
  municipio: ['Municipio', 'Município', 'MUNICIPIO'],
  ch: ['Carga Horária Total (H)', 'CH Total', 'CH TOTAL', 'Carga Horária Total'],
  conf: ['Aulas Confirmadas', 'Confirmadas', 'AULAS CONFIRMADAS', 'Carga Horária Confirmada (H)'],
  agu: ['Aguardando Confirmação (H)', 'Aulas Aguardando Confirmação', 'Aguardando', 'AGUARDANDO']
};

function processarEscolas(pasta, avisos, fontes) {
  const unidades = new Map();        // nome da unidade -> unidade
  const turmaDono = new Map();       // id da turma -> arquivo que a trouxe primeiro

  for (const arquivo of listarArquivos(pasta, ['.xlsx'])) {
    let linhas;
    try {
      const wb = abrirXlsx(fs.readFileSync(path.join(pasta, arquivo)));
      linhas = wb.ler(0) || [];
    } catch (e) {
      avisos.push(`Escolas: não foi possível ler "${arquivo}" (${e.message}). O arquivo foi ignorado.`);
      continue;
    }
    const col = colunas(linhas[0]);
    if (!col.tem('Disciplina')) {
      avisos.push(`Escolas: "${arquivo}" não tem a coluna "Disciplina". O arquivo foi ignorado.`);
      continue;
    }
    const dados = linhas.slice(1).filter(l => l && l.length);
    const nomeArquivo = arquivo.replace(/\.xlsx$/i, '');
    const contextoSede = Boolean(detectarAnexo(nomeArquivo)) || dados.some(l => detectarAnexo(l.join(' ')));
    const unidadesDoArquivo = new Set();
    let ignoradasDuplicadas = 0, usadas = 0;

    for (const l of dados) {
      const disc = String(col.valor(l, COL.disciplina)).trim();
      if (!disc) continue;
      const idTurma = apenasDigitos(col.valor(l, COL.idTurma));
      if (idTurma) {
        const dono = turmaDono.get(idTurma);
        if (dono && dono !== arquivo) { ignoradasDuplicadas++; continue; }
        turmaDono.set(idTurma, arquivo);
      }
      const nomeOriginal = String(col.valor(l, COL.escola) || nomeArquivo).trim();
      const turmaNome = String(col.valor(l, COL.turma) || col.valor(l, COL.idTurma) || 'Turma não identificada').trim();
      const unidadeLinha = detectarAnexo([nomeOriginal, turmaNome, ...l].join(' '));
      const nome = unidadeLinha || (contextoSede ? CONFIG.sede.nome : nomeOriginal);

      let u = unidades.get(nome);
      if (!u) {
        u = { nome, inep: '', municipio: '', arquivos: new Set(), turmas: new Map() };
        unidades.set(nome, u);
      }
      u.arquivos.add(arquivo);
      unidadesDoArquivo.add(nome);
      if (!u.inep) u.inep = apenasDigitos(col.valor(l, COL.inep));
      if (!u.municipio) u.municipio = String(col.valor(l, COL.municipio) || '').trim();

      let t = u.turmas.get(turmaNome);
      if (!t) { t = { nome: turmaNome, ids: new Set(), total: 0, conf: 0, agu: 0, disc: [] }; u.turmas.set(turmaNome, t); }
      if (idTurma) t.ids.add(idTurma);
      const ch = numero(col.valor(l, COL.ch));
      const conf = numero(col.valor(l, COL.conf));
      const agu = numero(col.valor(l, COL.agu));
      t.total += ch; t.conf += conf; t.agu += agu;
      t.disc.push([disc.replace(/\s+/g, ' ').trim(), r2(ch), r2(conf), r2(agu)]);
      usadas++;
    }
    if (ignoradasDuplicadas) {
      avisos.push(`Escolas: "${arquivo}" repete ${ignoradasDuplicadas} linha(s) de turmas que já estavam em outro arquivo. As repetições foram ignoradas para não contar em dobro.`);
    }
    fontes.push({ arquivo, linhas: usadas, unidades: [...unidadesDoArquivo] });
  }

  const lista = [];
  for (const u of unidades.values()) {
    const turmas = [], excluidas = [];
    for (const t of u.turmas.values()) {
      const mod = modalidade(t.nome);
      const percent = t.total ? t.conf / t.total * 100 : 0;
      const base = { nome: t.nome, ids: [...t.ids], mod, total: r2(t.total), conf: r2(t.conf), agu: r2(t.agu) };
      if (t.disc.every(d => d[2] === 0 && d[3] === 0)) { excluidas.push({ ...base, motivo: 'sem-registro' }); continue; }
      // Turmas concluídas de EJA e Alfabetiza não entram nos registros nem na
      // contabilidade da escola e da GRE (regra mantida do painel anterior).
      if (percent >= CONFIG.percentualConcluida && mod !== 'regular') { excluidas.push({ ...base, motivo: 'concluida' }); continue; }
      turmas.push({ ...base, disc: t.disc });
    }
    const total = turmas.reduce((s, t) => s + t.total, 0);
    if (!total) {
      avisos.push(`Escolas: "${u.nome}" não tem carga horária válida nos arquivos enviados e não aparece no painel.`);
      continue;
    }
    lista.push({
      id: slug(u.nome), nome: u.nome, inep: u.inep, municipio: u.municipio,
      arquivos: [...u.arquivos], anexoDe: null, turmas, excluidas
    });
  }
  const sede = lista.find(u => norm(u.nome) === norm(CONFIG.sede.nome));
  for (const u of lista) {
    if (sede && u !== sede && CONFIG.anexos.some(a => norm(a.nome) === norm(u.nome))) u.anexoDe = sede.id;
  }
  // IDs únicos mesmo se dois nomes gerarem o mesmo slug.
  const vistos = new Map();
  for (const u of lista) {
    const n = (vistos.get(u.id) || 0) + 1; vistos.set(u.id, n);
    if (n > 1) u.id = `${u.id}-${n}`;
  }
  return lista;
}

/* ------------------------------------------------------------ vínculo com unidades */

function criarLocalizador(unidades) {
  const porInep = new Map();
  for (const u of unidades) {
    if (!u.inep) continue;
    if (!porInep.has(u.inep)) porInep.set(u.inep, []);
    porInep.get(u.inep).push(u);
  }
  const nomes = unidades.map(u => ({ u, n: norm(u.nome) }));

  function porNome(texto, permitirParcial) {
    const alvo = norm(texto);
    if (!alvo) return null;
    let melhor = null;
    for (const { u, n } of nomes) {
      if (alvo === n) return u;
      const contem = alvo.includes(n) || (permitirParcial && alvo.length >= 10 && n.includes(alvo));
      if (contem && (!melhor || n.length > norm(melhor.nome).length)) melhor = u;
    }
    return melhor;
  }

  return function localizar({ escola, inep, extra = '', arquivo = '' }) {
    const texto = [escola, extra].join(' ');
    const anexo = CONFIG.anexos.find(a => norm(texto).includes(a.marcador));
    if (anexo) {
      const u = nomes.find(x => x.n === norm(anexo.nome));
      if (u) return u.u;
    }
    const doInep = porInep.get(apenasDigitos(inep));
    if (doInep?.length === 1) return doInep[0];
    if (doInep?.length > 1) return doInep.find(u => !u.anexoDe) || doInep[0];
    return porNome(escola, true) || porNome(arquivo.replace(/\.[a-z]+$/i, ''), false);
  };
}

function lerTabelaCsv(caminho) {
  const linhas = lerCsv(decodificarTexto(fs.readFileSync(caminho)));
  const col = colunas(linhas[0]);
  return { col, linhas: linhas.slice(1) };
}

/* ------------------------------------------------------------ professores */

function processarProfessores(pasta, localizar, avisos, fontes) {
  const lista = [];
  for (const arquivo of listarArquivos(pasta, ['.csv'])) {
    let tabela;
    try { tabela = lerTabelaCsv(path.join(pasta, arquivo)); }
    catch (e) { avisos.push(`Professores: não foi possível ler "${arquivo}" (${e.message}).`); continue; }
    const { col, linhas } = tabela;
    if (!col.tem('PROFESSOR')) { avisos.push(`Professores: "${arquivo}" não tem a coluna "PROFESSOR". O arquivo foi ignorado.`); continue; }
    let n = 0, semEscola = 0;
    for (const l of linhas) {
      const nome = String(col.valor(l, ['PROFESSOR', 'Professor', 'NOME'])).replace(/\s+/g, ' ').trim();
      if (!nome) continue;
      const escola = String(col.valor(l, ['ESCOLA', 'Escola', 'UNIDADE ESCOLAR']) || '').trim();
      const reg = numero(col.valor(l, ['CH REGIS.', 'CH REG.', 'CH REGISTRADA', 'CH REGIS']));
      const esp = numero(col.valor(l, ['CH ESP.', 'CH ESP', 'CH ESPERADA']));
      let pct;
      if (esp) pct = reg / esp * 100;
      else {
        pct = numero(col.valor(l, ['%REGISTRADO', '% REGISTRADO', 'PERCENTUAL']));
        if (pct <= 1) pct *= 100;
      }
      const u = localizar({ escola, inep: col.valor(l, ['INEP', 'INEP ESCOLA']), arquivo });
      if (!u) semEscola++;
      lista.push({ nome, unidade: u ? u.id : null, escola: escola || (u ? u.nome : ''), reg: r2(reg), esp: r2(esp), pct: r2(pct) });
      n++;
    }
    if (semEscola) avisos.push(`Professores: ${semEscola} registro(s) de "${arquivo}" não foram associados a nenhuma escola carregada.`);
    fontes.push({ arquivo, linhas: n });
  }
  return lista;
}

/* ------------------------------------------------------------ evasão */

const GRAVIDADE = s => {
  const c = norm(s.classe), t = norm(s.situacao);
  if (c.includes('INATIV')) return 5;
  if (t.includes('ALTISSIMO')) return 4;
  if (t.includes('ALTO')) return 3;
  return 2;
};

function processarEvasao(pasta, localizar, avisos, fontes) {
  const porChave = new Map();
  let repetidos = 0;
  for (const arquivo of listarArquivos(pasta, ['.csv'])) {
    let tabela;
    try { tabela = lerTabelaCsv(path.join(pasta, arquivo)); }
    catch (e) { avisos.push(`Evasão: não foi possível ler "${arquivo}" (${e.message}).`); continue; }
    const { col, linhas } = tabela;
    let n = 0, semEscola = 0;
    for (const l of linhas) {
      const aluno = String(col.valor(l, ['ALUNO', 'NOME DO ALUNO', 'ESTUDANTE'])).replace(/\s+/g, ' ').trim();
      if (!aluno) continue;
      const escola = String(col.valor(l, ['ESCOLA', 'UNIDADE ESCOLAR', 'NOME DA ESCOLA']) || arquivo.replace(/\.csv$/i, '')).trim();
      const reg = {
        aluno,
        ra: String(col.valor(l, ['RA', 'MATRÍCULA', 'MATRICULA']) || '').trim(),
        escola,
        etapa: String(col.valor(l, ['ETAPA', 'TURMA', 'ETAPA/TURMA']) || '').trim(),
        classe: String(col.valor(l, ['CLASS.', 'CLASS', 'CLASSIFICAÇÃO', 'CLASSIFICACAO']) || '').trim(),
        situacao: String(col.valor(l, ['SIT.', 'SIT', 'SITUAÇÃO', 'SITUACAO']) || '').trim()
      };
      const u = localizar({ escola, inep: col.valor(l, ['INEP']), extra: reg.etapa, arquivo });
      reg.unidade = u ? u.id : null;
      if (!u) semEscola++;
      const chave = (reg.ra ? 'RA' + reg.ra : 'N' + norm(aluno)) + '|' + norm(escola);
      const existente = porChave.get(chave);
      if (existente) {
        repetidos++;
        if (GRAVIDADE(reg) > GRAVIDADE(existente)) porChave.set(chave, reg);
      } else porChave.set(chave, reg);
      n++;
    }
    if (semEscola) avisos.push(`Evasão: ${semEscola} aluno(s) de "${arquivo}" não foram associados a nenhuma escola carregada.`);
    fontes.push({ arquivo, linhas: n });
  }
  if (repetidos) avisos.push(`Evasão: ${repetidos} aluno(s) apareciam em mais de um arquivo e foram contados uma vez só (mantida a situação mais grave).`);
  return [...porChave.values()];
}

/* ------------------------------------------------------------ planilha geral da SEDUC */

function rotuloMes(v) {
  if (typeof v === 'number' && v > 20000) {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  }
  const s = String(v ?? '').trim();
  const m = /^(\d{1,2})[/.-](\d{4})$/.exec(s);
  return m ? `${m[1].padStart(2, '0')}/${m[2]}` : s;
}

const chaveMes = rot => { const m = /^(\d{2})\/(\d{4})$/.exec(rot); return m ? Number(m[2]) * 100 + Number(m[1]) : 0; };

function paraPct(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? r3(n * 100) : null;
}

function processarGre(pasta, unidades, avisos, agora) {
  const arquivos = listarArquivos(pasta, ['.xlsx']);
  if (!arquivos.length) return null;
  if (arquivos.length > 1) avisos.push(`GRE: há ${arquivos.length} planilhas em public/gre. Foi usada "${arquivos[arquivos.length - 1]}".`);
  const arquivo = arquivos[arquivos.length - 1];
  let wb;
  try { wb = abrirXlsx(fs.readFileSync(path.join(pasta, arquivo))); }
  catch (e) { avisos.push(`GRE: não foi possível ler "${arquivo}" (${e.message}).`); return null; }

  const alvo = norm(CONFIG.gre);
  const ehAlvo = v => { const n = norm(v); return n === alvo || (n.includes('21') && n.endsWith('GRE') && n.length <= 6); };

  // 1) Percentual por GRE e mês
  const nomeGeral = wb.abas.find(a => norm(a) === 'GREGERAL') ?? wb.abas[0];
  const m = wb.ler(nomeGeral) || [];
  const meses = (m[0] || []).slice(1).map(rotuloMes).filter(Boolean);
  const linhas = m.slice(1).filter(l => l && l[0]).map(l => ({ gre: String(l[0]).trim(), vals: meses.map((_, i) => paraPct(l[i + 1])) }));

  // 2) Percentual por etapa (somente a GRE do painel)
  let etapas = [];
  const nomeEtapas = wb.abas.find(a => norm(a) === 'GERAL');
  if (nomeEtapas) {
    const e = wb.ler(nomeEtapas, { manterLinha: ehAlvo }) || [];
    const mesesE = (e[0] || []).slice(2).map(rotuloMes);
    etapas = e.slice(1).filter(l => l && l[0] && ehAlvo(l[0]) && l[1]).map(l => ({
      etapa: String(l[1]).trim(),
      vals: meses.map(mes => { const i = mesesE.indexOf(mes); return i < 0 ? null : paraPct(l[i + 2]); })
    }));
  }

  // 3) Abas mensais (MMAAAA) com uma linha por turma
  const abasMes = wb.abas.filter(a => /^\d{6}$/.test(a))
    .map(a => ({ aba: a, mes: `${a.slice(0, 2)}/${a.slice(2)}` }))
    .sort((x, y) => chaveMes(x.mes) - chaveMes(y.mes));
  const mesesTurma = abasMes.map(x => x.mes);
  const turmas = new Map();
  for (const [mi, { aba }] of abasMes.entries()) {
    const t = wb.ler(aba, { manterLinha: ehAlvo }) || [];
    const col = colunas(t[0]);
    const iGre = col.indice('GRE'), iCod = col.indice('Código turma'), iInep = col.indice('INEP');
    if (iGre === undefined || iCod === undefined) { avisos.push(`GRE: a aba "${aba}" não tem as colunas esperadas e foi ignorada.`); continue; }
    for (const l of t.slice(1)) {
      if (!l || !ehAlvo(l[iGre])) continue;
      const id = apenasDigitos(l[iCod]);
      if (!id) continue;
      let x = turmas.get(id);
      if (!x) {
        x = { id, inep: apenasDigitos(l[iInep]), nome: '', etapa: '', matriculas: 0,
          e: Array(mesesTurma.length).fill(0), r: Array(mesesTurma.length).fill(0),
          pe: Array(mesesTurma.length).fill(0), pr: Array(mesesTurma.length).fill(0),
          me: Array(mesesTurma.length).fill(0), mr: Array(mesesTurma.length).fill(0) };
        turmas.set(id, x);
      }
      x.nome = String(col.valor(l, ['Nome da turma']) || x.nome);
      x.etapa = String(col.valor(l, ['Etapa Censo']) || x.etapa);
      x.matriculas = numero(col.valor(l, ['Matrículas'])) || x.matriculas;
      x.e[mi] += numero(col.valor(l, ['Carga horária total esperada']));
      x.r[mi] += numero(col.valor(l, ['Carga horária total registrada']));
      x.pe[mi] += numero(col.valor(l, ['Carga horária esperada Português']));
      x.pr[mi] += numero(col.valor(l, ['Carga horária registrada Português']));
      x.me[mi] += numero(col.valor(l, ['Carga horária esperada Matemática']));
      x.mr[mi] += numero(col.valor(l, ['Carga horária registrada Matemática']));
      x.ultimoMes = mi;
    }
  }

  // Liga as turmas mensais às unidades do painel (pelo código da turma; se não
  // houver, pelo nome do anexo e pelo INEP da escola).
  const turmaUnidade = new Map();
  for (const u of unidades) for (const t of u.turmas.concat(u.excluidas)) for (const id of t.ids) turmaUnidade.set(id, u);
  const sedePorInep = new Map();
  for (const u of unidades) if (u.inep && !u.anexoDe && !sedePorInep.has(u.inep)) sedePorInep.set(u.inep, u);
  const n = mesesTurma.length;
  const vazio = () => ({ e: Array(n).fill(0), r: Array(n).fill(0), pe: Array(n).fill(0), pr: Array(n).fill(0), me: Array(n).fill(0), mr: Array(n).fill(0), matriculas: 0 });
  const porUnidade = new Map();
  const totalGre = vazio();
  let semUnidade = 0;
  for (const x of turmas.values()) {
    let u = turmaUnidade.get(x.id);
    if (!u) {
      const anexo = CONFIG.anexos.find(a => norm(x.nome).includes(a.marcador));
      u = anexo ? unidades.find(v => norm(v.nome) === norm(anexo.nome)) : sedePorInep.get(x.inep);
    }
    const alvos = [totalGre];
    if (u) { if (!porUnidade.has(u.id)) porUnidade.set(u.id, vazio()); alvos.push(porUnidade.get(u.id)); }
    else semUnidade++;
    for (const a of alvos) {
      for (let i = 0; i < n; i++) {
        a.e[i] += x.e[i]; a.r[i] += x.r[i]; a.pe[i] += x.pe[i]; a.pr[i] += x.pr[i]; a.me[i] += x.me[i]; a.mr[i] += x.mr[i];
      }
      if (x.ultimoMes === n - 1 || x.ultimoMes === n - 2) a.matriculas += x.matriculas;
    }
  }
  if (semUnidade) avisos.push(`GRE: ${semUnidade} turma(s) da ${CONFIG.gre} na planilha da SEDUC pertencem a escolas sem planilha em public/dados. Elas entram só no total da GRE.`);

  // Conferência: a soma das turmas deve reproduzir o percentual oficial da GRE.
  const linhaAlvo = linhas.find(l => ehAlvo(l.gre));
  if (linhaAlvo) {
    let maiorDif = 0;
    mesesTurma.forEach((mes, i) => {
      const oficial = linhaAlvo.vals[meses.indexOf(mes)];
      const calc = totalGre.e[i] ? totalGre.r[i] / totalGre.e[i] * 100 : null;
      if (oficial !== null && oficial !== undefined && calc !== null) maiorDif = Math.max(maiorDif, Math.abs(oficial - calc));
    });
    if (maiorDif > 0.5) avisos.push(`GRE: a soma das turmas difere do percentual oficial da ${CONFIG.gre} em até ${maiorDif.toFixed(1)} ponto(s).`);
  }

  // Mês parcial: o mês corrente, ou um último mês muito abaixo dos anteriores.
  const hoje = new Intl.DateTimeFormat('pt-BR', { timeZone: CONFIG.fusoHorario, month: '2-digit', year: 'numeric' }).format(agora);
  let parcial = meses.includes(hoje) ? hoje : null;
  if (!parcial && meses.length > 2) {
    const medias = meses.map((_, i) => { const v = linhas.map(l => l.vals[i]).filter(x => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
    const anteriores = medias.slice(0, -1).filter(x => x !== null).sort((a, b) => a - b);
    const mediana = anteriores[Math.floor(anteriores.length / 2)];
    const ultimo = medias[medias.length - 1];
    if (ultimo !== null && mediana && ultimo < mediana * 0.5) parcial = meses[meses.length - 1];
  }

  const serie = a => ({
    e: a.e.map(r2), r: a.r.map(r2),
    pt: { e: a.pe.map(r2), r: a.pr.map(r2) },
    mat: { e: a.me.map(r2), r: a.mr.map(r2) },
    matriculas: a.matriculas || null
  });
  const seriesTurmas = {};
  for (const x of turmas.values()) if (turmaUnidade.has(x.id)) seriesTurmas[x.id] = { e: x.e.map(r2), r: x.r.map(r2), etapa: x.etapa };

  return {
    arquivo,
    meses, parcial, linhas, etapas,
    mensal: {
      meses: mesesTurma,
      gre: serie(totalGre),
      unidades: Object.fromEntries([...porUnidade].map(([id, a]) => [id, serie(a)])),
      turmas: seriesTurmas
    }
  };
}

/* ------------------------------------------------------------ orquestração */

export function processarTudo(raizPublic, agora = new Date()) {
  const avisos = [];
  const fontes = { escolas: [], professores: [], evasao: [], gre: null };
  const unidades = processarEscolas(path.join(raizPublic, 'dados'), avisos, fontes.escolas);
  const localizar = criarLocalizador(unidades);
  const professores = processarProfessores(path.join(raizPublic, 'professores'), localizar, avisos, fontes.professores);
  const evasao = processarEvasao(path.join(raizPublic, 'evasao'), localizar, avisos, fontes.evasao);
  const gre = processarGre(path.join(raizPublic, 'gre'), unidades, avisos, agora);
  if (gre) fontes.gre = gre.arquivo;

  // Etapa censo de cada turma (vem da planilha da SEDUC) ajuda nos filtros.
  if (gre?.mensal?.turmas) {
    for (const u of unidades) for (const t of u.turmas) {
      const s = t.ids.map(id => gre.mensal.turmas[id]).find(Boolean);
      if (s?.etapa) t.etapa = s.etapa;
    }
  }

  unidades.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return {
    versao: 3,
    geradoEm: agora.toISOString(),
    gre: CONFIG.gre,
    metasPadrao: CONFIG.metasPadrao,
    fontes,
    avisos,
    unidades,
    professores,
    evasao,
    gres: gre ? { arquivo: gre.arquivo, meses: gre.meses, parcial: gre.parcial, linhas: gre.linhas, etapas: gre.etapas } : null,
    mensal: gre ? gre.mensal : null
  };
}
