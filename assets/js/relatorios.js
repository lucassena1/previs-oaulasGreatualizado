// Relatórios em PDF e Excel, com numeração e histórico (registro) de emissões.

import { PDF } from './pdf.js';
import { PastaExcel } from './xlsx.js';
import { fmtNum, fmtPct, fmtPontos, fmtDataHora, fmtData, mesCurto, mesLongo, titulo, nomeArquivo, baixar, armazenamento, toast, somar, norm, agrupar } from './util.js';
import { resumoUnidade, resumoGre, pctSerie, rankingMensalGres } from './dados.js';
import { FAIXAS, INFO_FAIXA, INFO_FAIXA_PROF, CATEGORIAS_EVASAO, INFO_EVASAO, faixa, metaDe, rotuloModalidade, rotuloModCurto, faltamParaMeta } from './regras.js';
import { EQUIPE, NOME_GERENTE } from './config.js';

/* ------------------------------------------------------------------ catálogo */

export const TIPOS = {
  panorama: { titulo: 'Panorama da GRE', descricao: 'Situação geral, régua de metas, ranking das escolas, evolução mensal e onde agir primeiro.', formatos: ['pdf', 'xlsx'], escopo: 'gre' },
  ranking: { titulo: 'Ranking das escolas', descricao: 'O ranking visual do painel: cartões lado a lado e barras com a meta marcada, em folha deitada.', formatos: ['pdf', 'xlsx'], escopo: 'gre' },
  gres: { titulo: 'Ranking das GREs', descricao: 'Todas as GREs do estado ordenadas pela média do ano e em cada mês, em cartões lado a lado, com a 21ª GRE em destaque.', formatos: ['pdf', 'xlsx'], escopo: 'gre' },
  escola: { titulo: 'Relatório da escola', descricao: 'Tudo sobre uma unidade: indicadores, mês a mês, turmas, disciplinas, docentes e alunos em risco.', formatos: ['pdf', 'xlsx'], escopo: 'escola' },
  pendencias: { titulo: 'Pendências', descricao: 'Só o que precisa de ação: disciplinas em risco ou atenção, aulas aguardando confirmação, docentes e alunos em risco.', formatos: ['pdf', 'xlsx'], escopo: 'escola-ou-todas' },
  docentes: { titulo: 'Registros dos docentes', descricao: 'Carga horária registrada por professor, com a situação de cada um.', formatos: ['pdf', 'xlsx'], escopo: 'escola-ou-todas' },
  evasao: { titulo: 'Alunos em risco de evasão', descricao: 'Relação nominal por escola e classificação, com o resumo por categoria.', formatos: ['pdf', 'xlsx'], escopo: 'escola-ou-todas' },
  evolucao: { titulo: 'Evolução mensal', descricao: 'Posição da GRE entre as demais e o percentual de cada escola e etapa, mês a mês.', formatos: ['pdf', 'xlsx'], escopo: 'gre' },
  base: { titulo: 'Base completa de dados', descricao: 'Planilha com todas as escolas, turmas, disciplinas, docentes, alunos e séries mensais, para análises próprias.', formatos: ['xlsx'], escopo: 'gre' }
};

/* ------------------------------------------------------------------ histórico */

const CHAVE_HIST = 'gre21.historico';
export const historico = {
  listar: () => armazenamento.ler(CHAVE_HIST, []),
  adicionar(item) { const l = historico.listar(); l.unshift(item); armazenamento.gravar(CHAVE_HIST, l.slice(0, 300)); },
  remover(codigo) { armazenamento.gravar(CHAVE_HIST, historico.listar().filter(i => i.codigo !== codigo)); },
  limpar() { armazenamento.gravar(CHAVE_HIST, []); }
};

function novoCodigo() {
  const d = new Date(), z = n => String(n).padStart(2, '0');
  const base = `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
  // Dois relatórios no mesmo segundo recebem sufixo, para o número nunca se repetir.
  const usados = new Set(historico.listar().map(h => h.codigo));
  let codigo = base, n = 2;
  while (usados.has(codigo)) codigo = `${base}-${n++}`;
  return codigo;
}

export function descreverEscopo(db, o) {
  const partes = [];
  if (TIPOS[o.tipo]?.escopo !== 'gre') partes.push(o.escola ? (db.porId.get(o.escola)?.exibicao || o.escola) : 'Todas as unidades');
  else partes.push(db.gre);
  if (o.modalidade && o.modalidade !== 'todos' && ['panorama', 'ranking', 'escola', 'pendencias'].includes(o.tipo)) partes.push(rotuloModalidade(o.modalidade));
  if (o.tipo === 'evasao' && o.filtroEvasao) {
    const f = o.filtroEvasao;
    if (f.categoria && f.categoria !== 'todas') partes.push(INFO_EVASAO[f.categoria].rotulo);
    if (f.busca) partes.push(`busca "${f.busca}"`);
  }
  if (o.tipo === 'docentes' && o.somentePendentes) partes.push('somente risco e atenção');
  return partes.join(', ');
}

/**
 * Gera o relatório, baixa o arquivo e registra no histórico.
 * params: { tipo, formato, escola, modalidade, observacoes, responsavel, cargo, assinatura, graficos, filtroEvasao, somentePendentes }
 */
export async function gerarRelatorio(ctx, params, botao) {
  const def = TIPOS[params.tipo];
  if (!def) return;
  const o = {
    formato: 'pdf', graficos: true, assinatura: false, observacoes: '', responsavel: armazenamento.ler('gre21.responsavel', ''), cargo: '',
    modalidade: ctx.estado.modalidade, ...params, metas: { ...ctx.metas }
  };
  if (def.escopo === 'escola' && !o.escola) { toast('Escolha uma escola para este relatório.', 'erro'); return; }
  const rotuloOriginal = botao?.innerHTML;
  if (botao) { botao.disabled = true; botao.textContent = 'Gerando…'; }
  try {
    const codigo = novoCodigo();
    const { bytes, nome } = await construir(ctx.db, o, codigo);
    const tipoMime = o.formato === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf';
    baixar(new Blob([bytes], { type: tipoMime }), nome);
    const { metas, ...resto } = o;
    historico.adicionar({
      codigo, quando: new Date().toISOString(), tipo: o.tipo, titulo: def.titulo, formato: o.formato,
      escopo: descreverEscopo(ctx.db, o), responsavel: o.responsavel, observacoes: o.observacoes,
      metas, dadosDe: ctx.db.geradoEm, params: resto, arquivo: nome
    });
    toast(`${def.titulo} nº ${codigo} gerado.`);
    ctx.aoGerarRelatorio?.();
  } catch (e) {
    console.error(e);
    toast(`Não foi possível gerar o relatório: ${e.message}`, 'erro', 8000);
  } finally {
    if (botao) { botao.disabled = false; botao.innerHTML = rotuloOriginal; }
  }
}

/** Monta o arquivo (usado também nos testes). */
export async function construir(db, o, codigo) {
  const montadores = o.formato === 'xlsx' ? XLSX : PDFS;
  const f = montadores[o.tipo];
  if (!f) throw new Error('formato não disponível para este relatório');
  const { bytes, partesNome } = await f(db, o, codigo);
  const nome = `${nomeArquivo([...partesNome, fmtData(new Date()).replace(/\//g, '-')].join(' - '))}.${o.formato === 'xlsx' ? 'xlsx' : 'pdf'}`;
  return { bytes, nome };
}

/* ------------------------------------------------------------------ PDF: base visual */

const COR = {
  tinta: '#17233a', tinta2: '#44526a', tinta3: '#66738a', linha: '#dfe5ec', fundo: '#f5f7fa',
  azul: '#1f6fd1', azulClaro: '#e7f0fc', contexto: '#c3cbd5', media: '#8994a3',
  marcaVerde: '#17923d', marcaOuro: '#f2b705', marcaAzul: '#0b6fd0'
};
const COR_FAIXA = { risco: '#d93d3d', atencao: '#f0a400', conforme: '#0f9488', acima: '#6a4ce2' };
const FUNDO_FAIXA = { risco: '#fdeded', atencao: '#fff4d9', conforme: '#e2f4f2', acima: '#efebfd' };
const COR_EV = { altissimo: '#d93d3d', alto: '#ee7a36', indefinido: '#8a95a5', inativo: '#3e4a5e' };
const FORMA_EV = { altissimo: 'triangulo-baixo', alto: 'losango', indefinido: 'circulo', inativo: 'quadrado' };
const SEQ = ['#f1f6fd', '#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];
const PT = 0.3528;

let logoBytes = null;
export function definirLogo(bytes) { logoBytes = bytes; }
async function carregarLogo() {
  if (logoBytes) return logoBytes;
  try {
    const r = await fetch('assets/img/logo-21gre.jpg');
    if (r.ok) logoBytes = new Uint8Array(await r.arrayBuffer());
  } catch { /* segue sem logotipo */ }
  return logoBytes;
}

async function novoPdf(db, { titulo: t, subtitulo, codigo, paisagem = false }) {
  const pdf = new PDF({ paisagem, margens: { e: 14, d: 14, t: 14, b: 17 } });
  const logo = await carregarLogo();
  const emitido = fmtDataHora(new Date());
  pdf.aoNovaPagina = p => {
    const larguraLogo = 34;
    if (logo) p.imagemJpeg('Logo', logo, p.m.e, 8.2, larguraLogo);
    const xt = p.m.e + (logo ? larguraLogo + 5 : 0);
    const maxT = p.W - p.m.d - xt - 52;
    p.texto(t, xt, 13.6, { tamanho: 12.5, negrito: true, max: maxT });
    p.texto(subtitulo, xt, 18.9, { tamanho: 8.3, cor: COR.tinta3, max: maxT });
    p.texto(`Relatório nº ${codigo}`, p.W - p.m.d, 13.6, { tamanho: 8.3, negrito: true, alinhar: 'direita', cor: COR.tinta2 });
    p.texto(`Emitido em ${emitido}`, p.W - p.m.d, 18.9, { tamanho: 7.8, alinhar: 'direita', cor: COR.tinta3 });
    const w = p.largUtil;
    p.retangulo(p.m.e, 22.6, w * .09, 0.9, { fundo: COR.marcaOuro });
    p.retangulo(p.m.e + w * .09, 22.6, w * .77, 0.9, { fundo: COR.marcaVerde });
    p.retangulo(p.m.e + w * .86, 22.6, w * .14, 0.9, { fundo: COR.marcaAzul });
    p.y = 29.5;
  };
  pdf.novaPagina();
  return pdf;
}

async function fecharPdf(pdf, db, o, tituloDoc) {
  const equipe = `${db.gre}   ${EQUIPE.map(([c, n]) => `${c.replace(/^Coord\.\s*/, '')}: ${n}`).join('   ')}`;
  pdf.emCadaPagina((n, total) => {
    const yb = pdf.H - 8.5;
    pdf.linha(pdf.m.e, yb - 3.4, pdf.W - pdf.m.d, yb - 3.4, { cor: COR.linha, espessura: 0.2 });
    const w = pdf.texto(`Dados de ${fmtDataHora(db.geradoEm)}     Página ${n} de ${total}`, pdf.W - pdf.m.d, yb, { tamanho: 6.4, alinhar: 'direita', cor: COR.tinta3 });
    pdf.texto(equipe, pdf.m.e, yb, { tamanho: 6.4, cor: COR.tinta3, max: pdf.largUtil - w - 6 });
  });
  return pdf.gerar({ titulo: tituloDoc, autor: o.responsavel || db.gre, assunto: `Relatório do painel de registro de aulas da ${db.gre}` });
}

function secao(pdf, t, descricao) {
  // Reserva espaço para o título e o começo do conteúdo, para o título não ficar sozinho no fim da página.
  pdf.garantir(descricao ? 38 : 30);
  pdf.y += 2.5;
  pdf.retangulo(pdf.m.e, pdf.y, 1.2, 5.2, { fundo: COR.azul });
  pdf.texto(t, pdf.m.e + 3.6, pdf.y + 4.2, { tamanho: 11, negrito: true });
  pdf.y += 7.6;
  if (descricao) { pdf.paragrafo(descricao, { tamanho: 8.2, cor: COR.tinta3 }); pdf.y += 1.6; }
}

function subtitulo(pdf, t, direita) {
  pdf.garantir(26);
  pdf.y += 1.5;
  pdf.texto(t, pdf.m.e, pdf.y + 3.6, { tamanho: 9.2, negrito: true, max: pdf.largUtil - (direita ? 60 : 0) });
  if (direita) direita(pdf.y + 2.4);
  pdf.y += 6.4;
}

function caixas(pdf, itens) {
  const gap = 3, h = 17.5;
  // Em páginas estreitas as caixas quebram em duas linhas, para os rótulos não serem cortados.
  let porLinha = itens.length;
  while (porLinha > 1 && (pdf.largUtil - gap * (porLinha - 1)) / porLinha < 34) porLinha = Math.ceil(porLinha / 2);
  const w = (pdf.largUtil - gap * (porLinha - 1)) / porLinha;
  const nLinhas = Math.ceil(itens.length / porLinha);
  pdf.garantir(nLinhas * (h + gap) + 2);
  itens.forEach(([rot, val, sub], i) => {
    const x = pdf.m.e + (i % porLinha) * (w + gap);
    const y = pdf.y + Math.floor(i / porLinha) * (h + gap);
    pdf.retangulo(x, y, w, h, { borda: COR.linha, raio: 1.8, espessura: 0.25 });
    pdf.texto(rot, x + 3, y + 5, { tamanho: 7.3, cor: COR.tinta3, max: w - 6 });
    pdf.texto(val, x + 3, y + 11.4, { tamanho: 13.5, negrito: true, max: w - 6 });
    if (sub) pdf.texto(sub, x + 3, y + 15.2, { tamanho: 6.8, cor: COR.tinta3, max: w - 6 });
  });
  pdf.y += nLinhas * (h + gap) + 1;
}

function selo(pdf, f, x, cy, { texto, tamanho = 8 } = {}) {
  const t = texto ?? INFO_FAIXA[f].rotulo;
  const h = tamanho * PT * 1.95;
  const w = pdf.largura(t, tamanho, true) + 9;
  pdf.retangulo(x, cy - h / 2, w, h, { fundo: FUNDO_FAIXA[f], raio: h / 2 });
  pdf.forma(INFO_FAIXA[f].forma, x + 3.5, cy, tamanho * 0.15, COR_FAIXA[f]);
  pdf.texto(t, x + 6, cy + tamanho * PT * 0.36, { tamanho, negrito: true });
  return w;
}

function medidor(pdf, x, y, w, h, pct, meta, cor) {
  pdf.retangulo(x, y, w, h, { fundo: '#e4e9ef', raio: h / 2 });
  const wf = Math.max(0, Math.min(100, pct)) / 100 * w;
  if (wf > 0.4) pdf.retangulo(x, y, wf, h, { fundo: cor, raio: h / 2 });
  if (meta !== null && meta !== undefined) {
    const xm = x + Math.min(100, Math.max(0, meta)) / 100 * w;
    pdf.retangulo(xm - 0.3, y - 1.1, 0.6, h + 2.2, { fundo: COR.tinta });
  }
}

const celulaSituacao = (pdf, c, f, rotulo, cor = COR_FAIXA[f], forma = INFO_FAIXA[f]?.forma) => {
  const cy = c.y + c.h / 2;
  pdf.forma(forma, c.x + c.pad + 1.5, cy, 1.15, cor);
  pdf.texto(rotulo, c.x + c.pad + 4.2, cy + 1.05, { tamanho: 7.8, max: c.w - c.pad * 2 - 4.2 });
  return true;
};

const celulaPct = (pdf, c, pct, meta, f) => {
  const cy = c.y + c.h / 2;
  const larguraTexto = 12.5;
  const wb = c.w - c.pad * 2 - larguraTexto - 1.5;
  if (wb > 6) medidor(pdf, c.x + c.pad, cy - 0.9, wb, 1.8, pct, meta, COR_FAIXA[f]);
  pdf.texto(fmtPct(pct), c.x + c.w - c.pad, cy + 1.05, { tamanho: 7.8, negrito: true, alinhar: 'direita' });
  return true;
};

function observacoes(pdf, texto) {
  const t = String(texto || '').trim();
  if (!t) return;
  secao(pdf, 'Observações e encaminhamentos');
  const tam = 9, lh = tam * PT * 1.38;
  const linhas = pdf.quebrar(t, pdf.largUtil - 8, tam);
  const h = linhas.length * lh + 6;
  const cabeNaPagina = h < pdf.H - pdf.m.b - 40;
  if (cabeNaPagina) pdf.garantir(h + 2);
  const y0 = pdf.y;
  if (cabeNaPagina) pdf.retangulo(pdf.m.e, y0, pdf.largUtil, h, { fundo: COR.fundo, borda: COR.linha, raio: 1.5 });
  pdf.y += 3;
  pdf.paragrafo(t, { x: pdf.m.e + 4, largura: pdf.largUtil - 8, tamanho: tam });
  if (cabeNaPagina) pdf.y = y0 + h;
  pdf.y += 3;
}

function assinaturas(pdf, o, segunda) {
  if (!o.assinatura) return;
  pdf.garantir(34);
  pdf.y += 18;
  const w = (pdf.largUtil - 24) / 2;
  const blocos = [[o.responsavel || '', o.cargo || 'Responsável pela emissão'], segunda];
  blocos.forEach(([nome, cargo], i) => {
    const x = pdf.m.e + i * (w + 24);
    pdf.linha(x, pdf.y, x + w, pdf.y, { cor: COR.tinta, espessura: 0.3 });
    pdf.texto(nome, x + w / 2, pdf.y + 4.6, { tamanho: 8.6, negrito: true, alinhar: 'centro', max: w });
    pdf.texto(cargo, x + w / 2, pdf.y + 8.6, { tamanho: 7.8, cor: COR.tinta3, alinhar: 'centro', max: w });
  });
  pdf.y += 13;
}

/* ------------------------------------------------------------------ PDF: gráficos */

function regua(pdf, { itens, meta, media, rotuloMedia }) {
  const x0 = pdf.m.e + 3, w = pdf.largUtil - 6;
  const vals = itens.map(i => i.pct);
  const min = Math.max(0, Math.floor(Math.min(meta - 12, ...vals, media ?? 100) / 10) * 10);
  const max = Math.ceil(Math.max(100, ...vals) / 5) * 5;
  const X = v => x0 + (Math.min(max, Math.max(min, v)) - min) / (max - min) * w;
  const r = 1.55, passo = 2 * r + 0.9;
  const fim = [];
  const pts = [...itens].sort((a, b) => a.pct - b.pct).map(it => {
    const px = X(it.pct); let l = 0;
    while (fim[l] !== undefined && px - fim[l] < 2 * r + 0.7) l++;
    fim[l] = px;
    return { ...it, px, l };
  });
  const topo = 10, base = topo + Math.max(1, fim.length) * passo + 1, h = base + 9;
  pdf.garantir(h + 2);
  const y0 = pdf.y;
  [['risco', min, meta - 3], ['atencao', meta - 3, meta], ['conforme', meta, meta + 3], ['acima', meta + 3, max]].forEach(([f, a, b]) => {
    const xa = X(Math.max(min, a)), xb = X(Math.min(max, b));
    if (xb - xa > 0.3) pdf.retangulo(xa, y0 + base + 0.8, xb - xa - (f === 'acima' ? 0 : 0.5), 1.3, { fundo: COR_FAIXA[f] });
  });
  for (let v = Math.ceil(min / 10) * 10; v <= max; v += 10) pdf.texto(`${v}%`, X(v), y0 + base + 6.4, { tamanho: 6.8, cor: COR.tinta3, alinhar: 'centro' });
  const xm = X(meta);
  pdf.linha(xm, y0 + 4.2, xm, y0 + base + 2.6, { cor: COR.tinta, espessura: 0.35 });
  pdf.texto(`Meta ${fmtPct(meta, 0)}`, xm, y0 + 3.2, { tamanho: 7.6, negrito: true, alinhar: 'centro' });
  if (media !== null && media !== undefined) {
    const xg = X(media);
    const perto = Math.abs(xg - xm) < 32;
    pdf.linha(xg, y0 + 4.2, xg, y0 + base + 2.6, { cor: COR.azul, espessura: 0.45 });
    const rot = `${rotuloMedia} ${fmtPct(media)}`;
    if (perto) pdf.texto(rot, xg + (xg < xm ? -1.5 : 1.5), y0 + 3.2, { tamanho: 7.6, negrito: true, cor: COR.azul, alinhar: xg < xm ? 'direita' : 'esquerda' });
    else pdf.texto(rot, xg, y0 + 3.2, { tamanho: 7.6, negrito: true, cor: COR.azul, alinhar: 'centro' });
  }
  for (const p of pts) pdf.forma(INFO_FAIXA[p.faixa].forma, p.px, y0 + base - r - 0.9 - p.l * passo, r, COR_FAIXA[p.faixa], '#ffffff');
  pdf.y = y0 + h;
}

function legendaFaixas(pdf, contagem, rotulos = INFO_FAIXA) {
  pdf.garantir(7);
  let x = pdf.m.e;
  for (const f of FAIXAS) {
    pdf.forma(INFO_FAIXA[f].forma, x + 1.5, pdf.y + 2, 1.3, COR_FAIXA[f]);
    const t = `${contagem[f]} ${typeof rotulos[f] === 'string' ? rotulos[f] : rotulos[f].plural}`;
    x += 5 + pdf.texto(t, x + 4.2, pdf.y + 3.1, { tamanho: 8.4, negrito: true }) + 7;
  }
  pdf.y += 7;
}

function linhas(pdf, { meses, series, parcial = -1, altura = 52 }) {
  pdf.garantir(altura + 12);
  // legenda
  let lx = pdf.m.e;
  for (const s of series.filter(s => s.legenda)) {
    const cor = s.tipo === 'destaque' ? COR.azul : s.tipo === 'media' ? COR.media : COR.contexto;
    pdf.linha(lx, pdf.y + 2, lx + 6, pdf.y + 2, { cor, espessura: s.tipo === 'destaque' ? 0.8 : 0.5 });
    lx += 8 + pdf.texto(s.legenda, lx + 7.5, pdf.y + 3, { tamanho: 7.8, cor: COR.tinta2 }) + 5;
  }
  if (parcial >= 0) pdf.texto(`* ${mesLongo(meses[parcial])}: mês em andamento`, pdf.W - pdf.m.d, pdf.y + 3, { tamanho: 7.2, cor: COR.tinta3, alinhar: 'direita' });
  pdf.y += 6;
  const x0 = pdf.m.e + 11, w = pdf.largUtil - 11 - 16, y0 = pdf.y + 1, h = altura - 10;
  const todos = series.flatMap(s => s.vals).filter(v => v !== null && v !== undefined);
  const yMax = Math.ceil(Math.max(100, ...todos) / 20) * 20;
  const n = meses.length;
  const X = i => x0 + (n <= 1 ? 0 : i / (n - 1)) * w;
  const Y = v => y0 + (1 - Math.min(yMax, Math.max(0, v)) / yMax) * h;
  if (parcial >= 0) {
    const xa = parcial > 0 ? (X(parcial - 1) + X(parcial)) / 2 : X(parcial) - 3;
    pdf.retangulo(xa, y0, X(parcial) - xa + 3, h, { fundo: '#eef1f5' });
  }
  for (let v = 0; v <= yMax; v += 20) {
    pdf.linha(x0, Y(v), x0 + w, Y(v), { cor: '#e8ecf1', espessura: 0.15 });
    pdf.texto(`${v}%`, x0 - 1.8, Y(v) + 1, { tamanho: 6.6, cor: COR.tinta3, alinhar: 'direita' });
  }
  meses.forEach((m, i) => pdf.texto(mesCurto(m) + (i === parcial ? '*' : ''), X(i), y0 + h + 4.4, { tamanho: 6.8, cor: COR.tinta3, alinhar: 'centro' }));
  const ordem = { contexto: 0, media: 1, destaque: 2 };
  for (const s of [...series].sort((a, b) => ordem[a.tipo] - ordem[b.tipo])) {
    const cor = s.tipo === 'destaque' ? COR.azul : s.tipo === 'media' ? COR.media : COR.contexto;
    const esp = s.tipo === 'destaque' ? 0.75 : s.tipo === 'media' ? 0.5 : 0.22;
    let trecho = [];
    const fechar = () => { if (trecho.length > 1) pdf.polilinha(trecho, { cor, espessura: esp }); trecho = []; };
    s.vals.forEach((v, i) => { if (v === null || v === undefined || i === parcial) fechar(); else trecho.push([X(i), Y(v)]); });
    fechar();
    if (parcial > 0 && s.tipo !== 'contexto' && s.vals[parcial] != null && s.vals[parcial - 1] != null) {
      pdf.polilinha([[X(parcial - 1), Y(s.vals[parcial - 1])], [X(parcial), Y(s.vals[parcial])]], { cor: s.tipo === 'destaque' ? '#a9c6ec' : '#c9ced6', espessura: esp });
    }
    if (s.tipo === 'destaque') {
      let ult = -1;
      s.vals.forEach((v, i) => {
        if (v === null || v === undefined) return;
        pdf.circulo(X(i), Y(v), 0.85, i === parcial ? { fundo: '#ffffff', borda: COR.azul, espessura: 0.35 } : { fundo: COR.azul, borda: '#ffffff', espessura: 0.25 });
        if (i !== parcial) ult = i;
      });
      if (ult >= 0) pdf.texto(fmtPct(s.vals[ult]), X(ult) + 2, Y(s.vals[ult]) - 1.6, { tamanho: 7.6, negrito: true, cor: COR.azul });
    }
  }
  pdf.y = y0 + h + 8;
}

function binCalor(v) {
  if (v === null || v === undefined) return -1;
  let b = 0;
  for (const lim of [40, 50, 60, 70, 80, 90, 100]) if (v >= lim) b++;
  return b;
}

function calor(pdf, { linhas: ls, meses, parcial = -1, rotulo = 'Escola', largRotulo = 62 }) {
  const completos = meses.map((m, i) => i).filter(i => i !== parcial);
  const media = vals => { const v = completos.map(i => vals[i]).filter(x => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  pdf.tabela({
    colunas: [{ titulo: rotulo, largura: largRotulo }, ...meses.map((m, i) => ({ titulo: mesCurto(m) + (i === parcial ? '*' : ''), alinhar: 'centro' })), { titulo: 'Média', largura: 15, alinhar: 'direita', negrito: true }],
    linhas: ls.map(l => [l.rotulo, ...l.vals.map(v => v === null || v === undefined ? '–' : fmtNum(v, 0)), fmtPct(media(l.vals))]),
    tamanho: 7.2, tamanhoCab: 7.2, pad: 1.25, zebra: null,
    fundoLinha: i => ls[i].total ? '#eef2f6' : null,
    celula: (i, j, c) => {
      if (j === 0 || j > meses.length) return false;
      const v = ls[i].vals[j - 1];
      const b = binCalor(v);
      if (b >= 0) pdf.retangulo(c.x + 0.4, c.y + 0.4, c.w - 0.8, c.h - 0.8, { fundo: SEQ[b], raio: 0.6 });
      pdf.texto(v === null || v === undefined ? '–' : fmtNum(v, 0), c.x + c.w / 2, c.y + c.h / 2 + 1, { tamanho: 7.2, alinhar: 'centro', cor: b >= 4 ? '#ffffff' : COR.tinta });
      return true;
    }
  });
  pdf.garantir(8);
  pdf.y += 2;
  let x = pdf.m.e;
  ['abaixo de 40%', '40–49', '50–59', '60–69', '70–79', '80–89', '90–99', '100% ou mais'].forEach((t, i) => {
    pdf.retangulo(x, pdf.y, 6, 3, { fundo: SEQ[i], raio: 0.5 });
    x += 7.5 + pdf.texto(t, x + 7.2, pdf.y + 2.5, { tamanho: 6.8, cor: COR.tinta3 }) + 4;
  });
  pdf.y += 6;
}

/* ------------------------------------------------------------------ PDF: ranking */

function itensRanking(resumos, complementares) {
  return [...resumos].sort((a, b) => b.pct - a.pct).map((r, i) => {
    const extras = [];
    if (r.agu > 0) extras.push(`${fmtNum(r.agu)} h aguardando`);
    if (complementares && r.contaProf.risco) extras.push(`${r.contaProf.risco} docente(s) em risco`);
    if (complementares && r.evasao.length) extras.push(`${r.evasao.length} aluno(s) em risco`);
    return { pos: i + 1, nome: r.u.exibicao, pct: r.pct, faixa: r.faixa, meta: r.meta, extras: extras.join('   ') || 'Sem pendências de confirmação' };
  });
}

/** Cartões lado a lado, como no painel. */
function cartoesRanking(pdf, itens, { colunas = 5 } = {}) {
  const gap = 2.2, h = 20;
  const w = (pdf.largUtil - gap * (colunas - 1)) / colunas;
  for (let i = 0; i < itens.length; i += colunas) {
    pdf.garantir(h + gap);
    const y0 = pdf.y;
    itens.slice(i, i + colunas).forEach((it, k) => {
      const x = pdf.m.e + k * (w + gap);
      const cor = COR_FAIXA[it.faixa];
      pdf.retangulo(x, y0, w, h, { borda: COR.linha, raio: 1.6, espessura: 0.25 });
      // posição
      pdf.retangulo(x + 2.2, y0 + 2.2, 5.8, 5.8, { fundo: COR.azulClaro, raio: 1.2 });
      pdf.texto(String(it.pos), x + 5.1, y0 + 6.15, { tamanho: 7.6, negrito: true, alinhar: 'centro', cor: '#1757ac' });
      // nome (até duas linhas, ao lado da posição)
      const largNome = w - 10 - 2.2;
      let linhasNome = pdf.quebrar(it.nome, largNome, 7, true);
      if (linhasNome.length > 2) linhasNome = [linhasNome[0], pdf._truncar(linhasNome.slice(1).join(' '), largNome, 7, true)];
      const lh = 2.95;
      const base = linhasNome.length === 1 ? y0 + 6.1 : y0 + 4.65;
      linhasNome.forEach((l, j) => pdf.texto(l, x + 10, base + j * lh, { tamanho: 7, negrito: true }));
      // barra com a meta e percentual à direita
      const wp = pdf.largura(fmtPct(it.pct), 8.8, true);
      const fimBarra = x + w - 2.2 - wp - 4.6;
      medidor(pdf, x + 2.2, y0 + 11.2, fimBarra - (x + 2.2), 2, it.pct, it.meta, cor);
      pdf.forma(INFO_FAIXA[it.faixa].forma, x + w - 2.2 - wp - 2, y0 + 12.15, 0.95, cor);
      pdf.texto(fmtPct(it.pct), x + w - 2.2, y0 + 13.35, { tamanho: 8.8, negrito: true, alinhar: 'direita' });
      // pendências
      pdf.texto(it.extras, x + 2.2, y0 + 17.6, { tamanho: 6.1, cor: COR.tinta3, max: w - 4.4 });
    });
    pdf.y = y0 + h + gap;
  }
}

/** Barras horizontais com a linha da meta (mesma leitura da tela). */
function barrasRanking(pdf, itens, { meta }) {
  const linhaH = 4.6;
  const xPos = pdf.m.e, larguraPos = 8;
  const xNome = xPos + larguraPos + 2.5, larguraNome = 78;
  const larguraValor = 22;
  const xBarra = xNome + larguraNome + 3;
  const larguraBarra = pdf.W - pdf.m.d - larguraValor - 3 - xBarra;
  const escala = Math.max(100, Math.ceil(Math.max(...itens.map(i => i.pct)) / 10) * 10);
  const X = v => xBarra + Math.min(escala, Math.max(0, v)) / escala * larguraBarra;
  let i = 0;
  while (i < itens.length) {
    pdf.garantir(18);
    const yTopo = pdf.y;
    const cabem = Math.max(1, Math.floor((pdf.H - pdf.m.b - yTopo - 12) / linhaH));
    const parte = itens.slice(i, i + cabem);
    const yIni = yTopo + 6;
    for (const v of [25, 50, 75, 100].filter(v => v <= escala)) pdf.linha(X(v), yIni, X(v), yIni + parte.length * linhaH, { cor: '#e8ecf1', espessura: 0.15 });
    parte.forEach((it, k) => {
      const y = yIni + k * linhaH;
      if (k % 2) pdf.retangulo(xPos, y, pdf.largUtil, linhaH, { fundo: '#f7f9fb' });
      pdf.texto(String(it.pos), xPos + larguraPos, y + 3.2, { tamanho: 7.2, cor: COR.tinta3, alinhar: 'direita' });
      pdf.texto(it.nome, xNome, y + 3.2, { tamanho: 7.4, negrito: true, max: larguraNome });
      const xf = X(it.pct);
      if (xf - xBarra > 0.4) pdf.retangulo(xBarra, y + 1.0, xf - xBarra, 2.6, { fundo: COR_FAIXA[it.faixa], raio: 0.5 });
      const wv = pdf.texto(fmtPct(it.pct), pdf.W - pdf.m.d, y + 3.2, { tamanho: 7.6, negrito: true, alinhar: 'direita' });
      pdf.forma(INFO_FAIXA[it.faixa].forma, pdf.W - pdf.m.d - wv - 2.2, y + 2.3, 0.95, COR_FAIXA[it.faixa]);
    });
    const yFim = yIni + parte.length * linhaH;
    const xm = X(meta);
    pdf.linha(xm, yIni - 1.5, xm, yFim + 1, { cor: COR.tinta, espessura: 0.4 });
    pdf.texto(`Meta ${fmtPct(meta, 0)}`, xm, yIni - 2.4, { tamanho: 7.4, negrito: true, alinhar: 'centro' });
    for (const v of [0, 25, 50, 75, 100].filter(v => v <= escala)) pdf.texto(`${v}%`, X(v), yFim + 4.3, { tamanho: 6.8, cor: COR.tinta3, alinhar: 'centro' });
    pdf.y = yFim + 8;
    i += parte.length;
  }
}

/* ------------------------------------------------------------------ PDF: ranking das GREs */

const maiuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
const AZUL_TEXTO = '#1757ac';
const juntarLista = l => l.length <= 1 ? (l[0] || '') : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`;

/** Cartões do ranking (um por mês e o da média do ano) e atalhos para a GRE do painel. */
function resumoGres(db) {
  const cartoes = rankingMensalGres(db);
  const meses = cartoes.filter(c => !c.media);
  const anual = cartoes.find(c => c.media);
  const completos = meses.filter(c => !c.parcial);
  const ultimo = completos[completos.length - 1];
  const parcial = meses.find(c => c.parcial);
  const daGre = c => c?.linhas.find(l => l.alvo);
  const periodo = completos.length ? `${mesCurto(completos[0].mes, true)} a ${mesCurto(ultimo.mes, true)}` : '';
  const mediaGres = c => { const v = c.linhas.map(l => l.v).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  // Comparação da GRE do painel com o 1º lugar e com a média das GREs, em cada cartão.
  const comparar = c => {
    const a = daGre(c), primeiro = c.linhas[0], media = mediaGres(c);
    return { v: a?.v ?? null, pos: a?.v == null ? null : a.pos, primeiro: primeiro?.gre ?? null, vPrimeiro: primeiro?.v ?? null,
      lidera: a?.pos === 1 && a.v != null, distPrimeiro: a?.v == null || primeiro?.v == null ? null : a.v - primeiro.v,
      media, distMedia: a?.v == null || media == null ? null : a.v - media };
  };
  return { cartoes, meses, anual, completos, ultimo, parcial, daGre, periodo, comparar };
}
const comSinal = d => d == null ? '–' : `${d >= 0.05 ? '+' : d <= -0.05 ? '-' : ''}${Math.abs(d).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

/** Ranking anual: cartões lado a lado, em até duas linhas (como na tela). */
function cartoesAnual(pdf, linhas) {
  const gap = 2.2, h = 16;
  const nLinhas = Math.ceil(linhas.length / 11);
  const porLinha = Math.ceil(linhas.length / nLinhas);
  const w = (pdf.largUtil - gap * (porLinha - 1)) / porLinha;
  pdf.garantir(nLinhas * (h + gap));
  const y0 = pdf.y;
  linhas.forEach((l, i) => {
    const x = pdf.m.e + (i % porLinha) * (w + gap);
    const y = y0 + Math.floor(i / porLinha) * (h + gap);
    pdf.retangulo(x, y, w, h, l.alvo ? { fundo: COR.azulClaro, borda: COR.azul, espessura: 0.55, raio: 1.6 } : { fundo: COR.fundo, borda: COR.linha, espessura: 0.25, raio: 1.6 });
    const cor = l.alvo ? AZUL_TEXTO : COR.tinta;
    const wp = pdf.texto(`${l.pos}º`, x + 2.4, y + 4.9, { tamanho: 7, cor: l.alvo ? AZUL_TEXTO : COR.tinta3 });
    pdf.texto(l.gre, x + 2.4 + wp + 1.5, y + 4.9, { tamanho: 7.6, negrito: true, cor, max: w - 4.8 - wp - 1.5 });
    pdf.texto(fmtPct(l.v), x + 2.4, y + 10.8, { tamanho: 11, negrito: true, cor });
    const wb = w - 4.8, wf = Math.max(0, Math.min(100, l.v ?? 0)) / 100 * wb;
    pdf.retangulo(x + 2.4, y + 12.7, wb, 1.3, { fundo: '#e4e9ef', raio: 0.65 });
    if (wf > 0.4) pdf.retangulo(x + 2.4, y + 12.7, wf, 1.3, { fundo: l.alvo ? COR.azul : COR.media, raio: 0.65 });
  });
  pdf.y = y0 + nLinhas * (h + gap) + 1;
}

/** Posição da GRE do painel em cada mês, em caixas pequenas. */
function faixaPosicoes(pdf, itens) {
  const gap = 2, h = 17;
  const w = (pdf.largUtil - gap * (itens.length - 1)) / itens.length;
  pdf.garantir(h + 3);
  const y = pdf.y;
  itens.forEach((it, i) => {
    const x = pdf.m.e + i * (w + gap);
    pdf.retangulo(x, y, w, h, it.media ? { fundo: COR.azulClaro, borda: COR.azul, espessura: 0.45, raio: 1.6 } : { borda: COR.linha, espessura: 0.25, raio: 1.6, ...(it.parcial ? { fundo: COR.fundo } : {}) });
    const cor = it.parcial ? COR.tinta3 : it.media ? AZUL_TEXTO : COR.tinta;
    pdf.texto(it.rotulo, x + w / 2, y + 4.7, { tamanho: 7.2, cor: it.media ? AZUL_TEXTO : COR.tinta3, negrito: !!it.media, alinhar: 'centro', max: w - 2 });
    pdf.texto(it.pos ? `${it.pos}º` : '–', x + w / 2, y + 11, { tamanho: 13.5, negrito: true, cor, alinhar: 'centro' });
    pdf.texto(fmtPct(it.v), x + w / 2, y + 14.9, { tamanho: 7.2, cor: COR.tinta2, alinhar: 'centro' });
  });
  pdf.y = y + h + 2;
}

/** Um cartão por mês com todas as GREs, do maior para o menor percentual (6 por página deitada). */
function cartoesMeses(pdf, cartoes, { porPagina = 6, titulo: t, descricao, semAno = false }) {
  const gap = 2.5, hTitulo = 6.8, pad = 1.3;
  const w = (pdf.largUtil - gap * (porPagina - 1)) / porPagina;
  for (let i = 0; i < cartoes.length; i += porPagina) {
    if (i > 0) pdf.novaPagina();
    secao(pdf, i === 0 ? t : `${t} (continuação)`, i === 0 ? descricao : null);
    const grupo = cartoes.slice(i, i + porPagina);
    const nLinhas = Math.max(...grupo.map(c => c.linhas.length));
    const disponivel = pdf.H - pdf.m.b - pdf.y - 3;
    const lh = Math.min(6.2, (disponivel - hTitulo - pad * 2) / nLinhas);
    const k = Math.min(1, lh / 6.2), comBarra = lh >= 4.3;
    const h = hTitulo + pad * 2 + nLinhas * lh;
    const y0 = pdf.y;
    grupo.forEach((c, n) => {
      const x = pdf.m.e + n * (w + gap);
      const corTitulo = c.media ? COR.azul : c.parcial ? COR.media : COR.tinta;
      pdf.retangulo(x, y0, w, hTitulo, { fundo: corTitulo, raio: 1.6 });
      pdf.retangulo(x, y0 + hTitulo / 2, w, hTitulo / 2, { fundo: corTitulo });
      const tam = 8.4;
      const nome = c.media ? '' : semAno ? mesLongo(c.mes).replace(/ de \d{4}$/, '') : mesLongo(c.mes);
      let rot = c.media ? 'Média do ano' : maiuscula(nome) + (c.parcial ? ' (parcial)' : '');
      if (!c.media && pdf.largura(rot, tam, true) > w - 4) rot = maiuscula(mesCurto(c.mes, true)) + (c.parcial ? ' (parcial)' : '');
      pdf.texto(rot, x + w / 2, y0 + hTitulo / 2 + tam * PT * 0.36, { tamanho: tam, negrito: true, cor: '#ffffff', alinhar: 'centro', max: w - 3 });
      const xNome = x + 8.4, xFim = x + w - 2.3;
      c.linhas.forEach((l, j) => {
        const yr = y0 + hTitulo + pad + j * lh;
        if (l.alvo) pdf.retangulo(x + 1.1, yr + 0.2, w - 2.2, lh - 0.4, { fundo: COR.azulClaro, borda: COR.azul, espessura: 0.35, raio: 1 });
        const yt = comBarra ? yr + lh * 0.56 : yr + lh / 2 + 1;
        const cor = l.alvo ? AZUL_TEXTO : COR.tinta;
        pdf.texto(`${l.pos}º`, x + 2.4, yt, { tamanho: 7 * k, cor: l.alvo ? AZUL_TEXTO : COR.tinta3 });
        const wv = pdf.texto(l.v == null ? '–' : fmtPct(l.v), xFim, yt, { tamanho: 7.6 * k, negrito: true, alinhar: 'direita', cor });
        pdf.texto(l.gre, xNome, yt, { tamanho: 7.6 * k, negrito: true, cor, max: xFim - xNome - wv - 1 });
        if (comBarra) {
          const yb = yr + lh * 0.72, hb = 0.85, wb = xFim - xNome;
          pdf.retangulo(xNome, yb, wb, hb, { fundo: '#e4e9ef', raio: hb / 2 });
          const wf = Math.max(0, Math.min(100, l.v ?? 0)) / 100 * wb;
          if (wf > 0.3) pdf.retangulo(xNome, yb, wf, hb, { fundo: l.alvo ? COR.azul : COR.media, raio: hb / 2 });
        }
      });
      pdf.retangulo(x, y0, w, h, { borda: COR.linha, raio: 1.6, espessura: 0.25 });
    });
    pdf.y = y0 + h + 3;
  }
}

/* ------------------------------------------------------------------ PDF: blocos de escola */

function cabecalhoUnidade(pdf, u, r, o) {
  pdf.garantir(36);
  pdf.texto(u.exibicao, pdf.m.e, pdf.y + 5.5, { tamanho: 15, negrito: true, max: pdf.largUtil });
  pdf.y += 9.5;
  const info = [`INEP ${u.inep || '–'}`, u.municipio ? `Município: ${titulo(u.municipio)}` : null, u.sede ? `Anexo do ${u.sede.exibicao}` : null,
    `Modalidade: ${rotuloModalidade(o.modalidade)}`, `Metas: regular ${fmtPct(o.metas.regular, 0)}, EJA e Alfabetiza ${fmtPct(o.metas.eja, 0)}`].filter(Boolean).join('     ');
  pdf.texto(info, pdf.m.e, pdf.y + 2.5, { tamanho: 8, cor: COR.tinta2, max: pdf.largUtil });
  pdf.y += 7;
  const ws = selo(pdf, r.faixa, pdf.m.e, pdf.y + 2.6, { texto: `${INFO_FAIXA[r.faixa].rotulo}: ${fmtPct(r.pct)}`, tamanho: 9 });
  medidor(pdf, pdf.m.e + ws + 5, pdf.y + 1.4, pdf.largUtil - ws - 5, 2.6, r.pct, r.meta, COR_FAIXA[r.faixa]);
  pdf.y += 8;
  const d = r.pct - r.meta;
  pdf.texto(`${fmtNum(r.conf)} de ${fmtNum(r.total)} horas de aula previstas foram confirmadas. ${d < 0 ? `Faltam ${fmtPontos(d)} para a meta de ${fmtPct(r.meta, 0)}.` : `Está ${fmtPontos(d)} acima da meta de ${fmtPct(r.meta, 0)}.`}`, pdf.m.e, pdf.y + 1, { tamanho: 8.6, cor: COR.tinta2, max: pdf.largUtil });
  pdf.y += 6;
}

function tabelaTurmas(pdf, turmas) {
  pdf.tabela({
    colunas: [{ titulo: 'Turma' }, { titulo: 'Etapa', largura: 22 }, { titulo: 'Modal.', largura: 15 }, { titulo: 'CH prevista', largura: 14, alinhar: 'direita' },
      { titulo: 'Confirm.', largura: 15, alinhar: 'direita' }, { titulo: 'Aguard.', largura: 14, alinhar: 'direita' }, { titulo: 'Percentual', largura: 28 }, { titulo: 'Situação', largura: 27 }],
    linhas: turmas.map(t => [t.nome, t.etapa || '–', rotuloModCurto(t.mod), fmtNum(t.total), fmtNum(t.conf), t.agu ? fmtNum(t.agu) : '–', fmtPct(t.pct), INFO_FAIXA[t.faixa].rotulo]),
    tamanho: 7.6,
    celula: (i, j, c) => j === 6 ? celulaPct(pdf, c, turmas[i].pct, turmas[i].meta, turmas[i].faixa) : j === 7 ? celulaSituacao(pdf, c, turmas[i].faixa, INFO_FAIXA[turmas[i].faixa].rotulo) : false
  });
}

function tabelaDisciplinas(pdf, disc, meta, { comTurma = false } = {}) {
  const colunas = [...(comTurma ? [{ titulo: 'Turma', largura: 52 }] : []), { titulo: 'Disciplina' }, { titulo: 'CH prevista', largura: 15, alinhar: 'direita' }, { titulo: 'Confirm.', largura: 15, alinhar: 'direita' },
    { titulo: 'Aguard.', largura: 14, alinhar: 'direita' }, { titulo: 'Faltam p/ meta', largura: 17, alinhar: 'direita', negrito: true }, { titulo: 'Percentual', largura: 28 }, { titulo: 'Situação', largura: 27 }];
  const k = comTurma ? 1 : 0;
  pdf.tabela({
    colunas,
    linhas: disc.map(d => [...(comTurma ? [d.turma] : []), titulo(d.nome), fmtNum(d.ch), fmtNum(d.conf, 1), d.agu ? fmtNum(d.agu, 1) : '–', d.faltam ? fmtNum(d.faltam) : '–', fmtPct(d.pct), INFO_FAIXA[d.faixa].rotulo]),
    tamanho: 7.6,
    celula: (i, j, c) => j === 5 + k ? celulaPct(pdf, c, disc[i].pct, disc[i].meta ?? meta, disc[i].faixa) : j === 6 + k ? celulaSituacao(pdf, c, disc[i].faixa, INFO_FAIXA[disc[i].faixa].rotulo) : false
  });
}

function tabelaDocentes(pdf, prof, { comEscola = false } = {}) {
  pdf.tabela({
    colunas: [...(comEscola ? [{ titulo: 'Escola', largura: 58 }] : []), { titulo: 'Docente' }, { titulo: 'CH registrada', largura: 19, alinhar: 'direita' }, { titulo: 'CH esperada', largura: 19, alinhar: 'direita' },
      { titulo: 'Percentual', largura: 28 }, { titulo: 'Situação', largura: 38 }],
    linhas: prof.map(p => [...(comEscola ? [p.escolaExib || ''] : []), p.exibicao, fmtNum(p.reg), fmtNum(p.esp), fmtPct(p.pct), INFO_FAIXA_PROF[p.faixa].rotulo]),
    tamanho: 7.6,
    celula: (i, j, c) => {
      const k = comEscola ? 1 : 0;
      if (j === 3 + k) return celulaPct(pdf, c, prof[i].pct, 90, prof[i].faixa);
      if (j === 4 + k) return celulaSituacao(pdf, c, prof[i].faixa, INFO_FAIXA_PROF[prof[i].faixa].rotulo);
      return false;
    }
  });
}

function tabelaAlunos(pdf, alunos, { comEscola = false, numerar = false } = {}) {
  const colunas = [...(numerar ? [{ titulo: 'Nº', largura: 9, alinhar: 'centro' }] : []), { titulo: 'Aluno' }, ...(comEscola ? [{ titulo: 'Escola', largura: 62 }] : []),
    { titulo: 'Etapa', largura: 28 }, { titulo: 'RA', largura: 22 }, { titulo: 'Classificação', largura: 41 }, { titulo: 'Situação', largura: 21 }];
  // índice da coluna "Classificação": Aluno, (Escola), Etapa, RA, Classificação
  const iClass = (numerar ? 1 : 0) + (comEscola ? 1 : 0) + 3;
  pdf.tabela({
    colunas,
    linhas: alunos.map((a, i) => [...(numerar ? [String(i + 1)] : []), a.exibicao, ...(comEscola ? [a.escolaExibicao] : []), a.etapa || '–', a.ra || '–', INFO_EVASAO[a.categoria].rotulo, a.situacao || '–']),
    tamanho: 7.6,
    celula: (i, j, c) => j === iClass ? celulaSituacao(pdf, c, null, INFO_EVASAO[alunos[i].categoria].rotulo, COR_EV[alunos[i].categoria], FORMA_EV[alunos[i].categoria]) : false
  });
}

function turmasComFaixa(r, metas) {
  return r.turmas.map(t => ({ ...t, meta: metaDe(t.mod, metas) })).map(t => ({ ...t, faixa: faixa(t.pct, t.meta) }));
}
function disciplinasDe(t) {
  return t.disc.map(([nome, ch, conf, agu]) => ({ nome, ch, conf, agu, pct: ch ? conf / ch * 100 : 0, turma: t.nome, meta: t.meta, faltam: faltamParaMeta(ch, conf, t.meta) }))
    .map(d => ({ ...d, faixa: faixa(d.pct, t.meta) }));
}
const ordemEvasao = (a, b) => CATEGORIAS_EVASAO.indexOf(a.categoria) - CATEGORIAS_EVASAO.indexOf(b.categoria) || a.exibicao.localeCompare(b.exibicao, 'pt-BR');

/* ------------------------------------------------------------------ PDFs */

const PDFS = {
  async ranking(db, o, codigo) {
    const g = resumoGre(db, o.modalidade, o.metas);
    if (!g.resumos.length) throw new Error('não há turmas nesta modalidade');
    const complementares = !(o.modalidade === 'eja' || o.modalidade === 'alfabetiza');
    const pdf = await novoPdf(db, { titulo: `Ranking das escolas da ${db.gre}`, subtitulo: `${rotuloModalidade(o.modalidade)}. Metas: regular ${fmtPct(o.metas.regular, 0)}, EJA e Alfabetiza ${fmtPct(o.metas.eja, 0)}`, codigo, paisagem: true });
    const itens = itensRanking(g.resumos, complementares);
    const d = g.pct - g.meta;
    secao(pdf, 'Ranking das escolas', `A ${db.gre} confirmou ${fmtPct(g.pct)} das aulas previstas. ${d < 0 ? `Faltam ${fmtPontos(d)} para a meta de ${fmtPct(g.meta, 0)}.` : `Está ${fmtPontos(d)} acima da meta de ${fmtPct(g.meta, 0)}.`} A marca escura em cada barra indica a meta.`);
    legendaFaixas(pdf, g.contagem);
    cartoesRanking(pdf, itens);
    pdf.novaPagina();
    secao(pdf, 'Ranking em barras', 'As mesmas posições, em barras. A linha vertical marca a meta; a cor e o símbolo indicam a situação de cada escola.');
    legendaFaixas(pdf, g.contagem);
    barrasRanking(pdf, itens, { meta: g.meta });
    observacoes(pdf, o.observacoes);
    assinaturas(pdf, o, [`Gerência da ${db.gre}`, NOME_GERENTE]);
    return { bytes: await fecharPdf(pdf, db, o, `Ranking das escolas — ${db.gre}`), partesNome: ['Ranking das escolas', db.gre] };
  },

  async gres(db, o, codigo) {
    if (!db.gres?.linhas?.length) throw new Error('a planilha geral da SEDUC não foi enviada');
    const { meses, anual, completos, ultimo, parcial, daGre, periodo, comparar } = resumoGres(db);
    const n = db.gres.linhas.length;
    const pdf = await novoPdf(db, { titulo: `Ranking das GREs — ${db.gre} em destaque`, subtitulo: 'Percentual de carga horária registrada sobre a esperada, segundo a planilha geral da SEDUC', codigo, paisagem: true });
    const alvoAnual = daGre(anual), noUltimo = daGre(ultimo);
    const posicoes = completos.map(c => ({ mes: c.mes, l: daGre(c) })).filter(x => x.l && x.l.v != null);
    if (alvoAnual && noUltimo && posicoes.length) {
      const melhor = Math.min(...posicoes.map(x => x.l.pos));
      caixas(pdf, [
        [`${db.gre} em ${mesLongo(ultimo.mes)}`, fmtPct(noUltimo.v), 'último mês completo'],
        [`Posição em ${mesCurto(ultimo.mes, true)}`, `${noUltimo.pos}º`, `de ${n} GREs`],
        ['Média do ano', fmtPct(alvoAnual.v), `meses completos (${periodo})`],
        ['Posição anual', `${alvoAnual.pos}º`, `de ${n} GREs, pela média do ano`],
        ['Melhor posição no ano', `${melhor}º`, juntarLista(posicoes.filter(x => x.l.pos === melhor).map(x => mesCurto(x.mes, true)))]
      ]);
    }
    secao(pdf, 'Ranking anual das GREs', `Média dos meses completos (${periodo}), da maior para a menor.${parcial ? ` ${maiuscula(mesLongo(parcial.mes))} ainda está em andamento e não entra na média.` : ''}`);
    cartoesAnual(pdf, anual.linhas);
    if (alvoAnual && posicoes.length) {
      const top3 = posicoes.filter(x => x.l.pos <= 3).length;
      secao(pdf, `Posição da ${db.gre} em cada mês`, `Entre as ${n} GREs do estado.${top3 ? ` A ${db.gre} ficou entre as três primeiras em ${top3} de ${posicoes.length} meses completos.` : ''}`);
      faixaPosicoes(pdf, [...meses.map(c => ({ rotulo: maiuscula(mesCurto(c.mes, true)) + (c.parcial ? '*' : ''), pos: daGre(c)?.v == null ? null : daGre(c).pos, v: daGre(c)?.v, parcial: c.parcial })),
        { rotulo: 'Média do ano', pos: alvoAnual.pos, v: alvoAnual.v, media: true }]);
      const colunas = [...meses, anual], cmp = colunas.map(comparar);
      secao(pdf, `${db.gre}, 1º lugar e média das GREs`);
      pdf.tabela({
        colunas: [{ titulo: '', largura: 46 }, ...colunas.map(c => ({ titulo: c.media ? 'Média do ano' : maiuscula(mesCurto(c.mes, true)) + (c.parcial ? '*' : ''), alinhar: 'direita' }))],
        linhas: [
          [db.gre, ...cmp.map(x => fmtPct(x.v))],
          ['1º lugar', ...cmp.map(x => x.primeiro ?? '–')],
          ['Percentual do 1º lugar', ...cmp.map(x => fmtPct(x.vPrimeiro))],
          ['Distância para o 1º (pontos)', ...cmp.map(x => x.lidera ? 'lidera' : comSinal(x.distPrimeiro))],
          [`Média das ${n} GREs`, ...cmp.map(x => fmtPct(x.media))],
          ['Diferença para a média (pontos)', ...cmp.map(x => comSinal(x.distMedia))]
        ],
        tamanho: 7.4, tamanhoCab: 7.2, pad: 1.2,
        fundoLinha: i => i === 0 ? COR.azulClaro : (i % 2 ? '#f4f6f9' : null)
      });
      if (parcial) { pdf.texto(`* ${maiuscula(mesLongo(parcial.mes))}: mês em andamento, com dados parciais.`, pdf.m.e, pdf.y + 2.4, { tamanho: 7.2, cor: COR.tinta3 }); pdf.y += 5; }
    }
    pdf.novaPagina();
    const anos = [...new Set(meses.map(c => c.mes.slice(3)))];
    cartoesMeses(pdf, [...meses, anual], { semAno: anos.length === 1, titulo: `Ranking por mês${anos.length === 1 ? ` em ${anos[0]}` : ''}`, descricao: `Em cada cartão, as GREs aparecem do maior para o menor percentual, e a ${db.gre} fica destacada. O último cartão ordena pela média do ano.` });
    observacoes(pdf, o.observacoes);
    assinaturas(pdf, o, [`Gerência da ${db.gre}`, NOME_GERENTE]);
    return { bytes: await fecharPdf(pdf, db, o, `Ranking das GREs — ${db.gre}`), partesNome: ['Ranking das GREs', db.gre] };
  },

  async escola(db, o, codigo) {
    const u = db.porId.get(o.escola);
    if (!u) throw new Error('escola não encontrada');
    const r = resumoUnidade(db, u, o.modalidade, o.metas);
    if (!r.temModalidade) throw new Error(`a unidade não tem turmas de ${rotuloModalidade(o.modalidade)}`);
    const complementares = !(o.modalidade === 'eja' || o.modalidade === 'alfabetiza');
    const pdf = await novoPdf(db, { titulo: 'Relatório de registro de aulas', subtitulo: u.exibicao, codigo });
    cabecalhoUnidade(pdf, u, r, o);
    const turmas = turmasComFaixa(r, o.metas).sort((a, b) => a.pct - b.pct);
    const pend = turmas.filter(t => t.faixa === 'risco' || t.faixa === 'atencao').length;
    const kp = [['CH prevista', fmtNum(r.total), `${r.turmas.length} turmas`], ['Aulas confirmadas', fmtNum(r.conf), fmtPct(r.pct)], ['Aguardando confirmação', fmtNum(r.agu), 'horas'], ['Turmas com pendência', fmtNum(pend), `${r.discRisco} disciplina(s) em risco`]];
    if (complementares) kp.push(['Docentes em risco', fmtNum(r.contaProf.risco), r.professores.length ? `de ${r.professores.length}` : 'sem arquivo'], ['Alunos em risco', fmtNum(r.evasao.length), 'evasão']);
    caixas(pdf, kp);
    if (o.graficos && u.serie && db.mensal) {
      secao(pdf, 'Mês a mês', 'Carga horária registrada sobre a esperada em cada mês, segundo a planilha da SEDUC (todas as modalidades).');
      const meses = db.mensal.meses;
      linhas(pdf, { meses, parcial: meses.indexOf(db.gres?.parcial), altura: 50, series: [
        { vals: pctSerie(db.mensal.gre), tipo: 'media', legenda: db.gre }, { vals: pctSerie(u.serie), tipo: 'destaque', legenda: 'Esta escola' }] });
    }
    secao(pdf, 'Turmas', 'Ordenadas da menor para a maior porcentagem de aulas confirmadas. A marca no trilho indica a meta da turma.');
    tabelaTurmas(pdf, turmas);
    secao(pdf, 'Disciplinas por turma', '"Faltam p/ meta" é o número de aulas que ainda precisam ser confirmadas para a disciplina atingir a meta da turma. As aulas aguardando confirmação passam a contar quando forem confirmadas.');
    for (const t of turmas) {
      subtitulo(pdf, t.nome, yy => selo(pdf, t.faixa, pdf.W - pdf.m.d - pdf.largura(`${INFO_FAIXA[t.faixa].rotulo}: ${fmtPct(t.pct)}`, 7.8, true) - 9, yy + 0.8, { texto: `${INFO_FAIXA[t.faixa].rotulo}: ${fmtPct(t.pct)}`, tamanho: 7.8 }));
      tabelaDisciplinas(pdf, disciplinasDe(t).sort((a, b) => a.pct - b.pct), t.meta);
      pdf.y += 2;
    }
    if (complementares) {
      secao(pdf, 'Docentes', 'Carga horária registrada sobre a esperada. Risco abaixo de 70%, atenção de 70% a 89,9%, conforme de 90% a 100%.');
      if (r.professores.length) tabelaDocentes(pdf, [...r.professores].sort((a, b) => a.pct - b.pct));
      else pdf.paragrafo('Nenhum arquivo de professores desta unidade foi enviado.', { tamanho: 8.6, cor: COR.tinta3 });
      secao(pdf, 'Alunos em risco de evasão');
      if (r.evasao.length) tabelaAlunos(pdf, [...r.evasao].sort(ordemEvasao));
      else pdf.paragrafo('Nenhum aluno desta unidade nos relatórios de evasão enviados.', { tamanho: 8.6, cor: COR.tinta3 });
    }
    const excl = u.excluidas.filter(t => o.modalidade === 'todos' || t.mod === o.modalidade);
    if (excl.length) {
      secao(pdf, 'Turmas fora do cálculo');
      pdf.paragrafo(excl.map(t => `${t.nome} (${t.motivo === 'concluida' ? 'concluída' : 'sem registros'})`).join('; ') + '.', { tamanho: 8, cor: COR.tinta2 });
    }
    observacoes(pdf, o.observacoes);
    assinaturas(pdf, o, ['Gestão da unidade escolar', 'Assinatura e carimbo']);
    return { bytes: await fecharPdf(pdf, db, o, `Relatório da escola — ${u.exibicao}`), partesNome: ['Relatorio da escola', u.exibicao] };
  },

  async pendencias(db, o, codigo) {
    const unidades = o.escola ? [db.porId.get(o.escola)].filter(Boolean) : [...db.unidades].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (!unidades.length) throw new Error('escola não encontrada');
    const complementares = !(o.modalidade === 'eja' || o.modalidade === 'alfabetiza');
    const pdf = await novoPdf(db, { titulo: 'Relatório de pendências', subtitulo: o.escola ? unidades[0].exibicao : `Todas as unidades da ${db.gre}`, codigo });
    const resumos = unidades.map(u => resumoUnidade(db, u, o.modalidade, o.metas)).filter(r => r.temModalidade);
    if (!o.escola) {
      secao(pdf, 'Resumo por unidade', `${rotuloModalidade(o.modalidade)}. Metas: regular ${fmtPct(o.metas.regular, 0)}, EJA e Alfabetiza ${fmtPct(o.metas.eja, 0)}.`);
      pdf.tabela({
        colunas: [{ titulo: 'Unidade' }, { titulo: 'Percentual', largura: 27 }, { titulo: 'Situação', largura: 21 }, { titulo: 'Disc. em risco', largura: 15, alinhar: 'direita' },
          { titulo: 'Disc. em atenção', largura: 16, alinhar: 'direita' }, { titulo: 'Aguard. (h)', largura: 15, alinhar: 'direita' }, { titulo: 'Docentes em risco', largura: 16, alinhar: 'direita' }, { titulo: 'Alunos em risco', largura: 15, alinhar: 'direita' }],
        linhas: resumos.map(r => [r.u.exibicao, fmtPct(r.pct), INFO_FAIXA[r.faixa].rotulo, String(r.discRisco), String(r.discAtencao), r.agu ? fmtNum(r.agu) : '–', complementares ? String(r.contaProf.risco) : '–', complementares ? String(r.evasao.length) : '–']),
        tamanho: 7.6,
        celula: (i, j, c) => j === 1 ? celulaPct(pdf, c, resumos[i].pct, resumos[i].meta, resumos[i].faixa) : j === 2 ? celulaSituacao(pdf, c, resumos[i].faixa, INFO_FAIXA[resumos[i].faixa].rotulo) : false
      });
    }
    resumos.forEach((r, idx) => {
      if (!o.escola || idx > 0) pdf.novaPagina();
      cabecalhoUnidade(pdf, r.u, r, o);
      const turmas = turmasComFaixa(r, o.metas);
      const disc = turmas.flatMap(disciplinasDe).filter(d => d.faixa === 'risco' || d.faixa === 'atencao')
        .sort((a, b) => a.turma.localeCompare(b.turma, 'pt-BR') || a.pct - b.pct);
      const comAgu = turmas.filter(t => t.agu > 0).sort((a, b) => b.agu - a.agu);
      const profRisco = complementares ? r.professores.filter(p => p.faixa === 'risco').sort((a, b) => a.pct - b.pct) : [];
      const alunos = complementares ? [...r.evasao].sort(ordemEvasao) : [];
      let algo = false;
      if (disc.length) {
        algo = true;
        secao(pdf, `Disciplinas em risco e em atenção (${disc.length})`, 'Componentes abaixo da meta da turma, agrupados por turma, da menor para a maior porcentagem. "Faltam p/ meta" é o número de aulas que ainda precisam ser confirmadas para a disciplina atingir a meta da turma.');
        const porTurma = agrupar(disc, d => d.turma);
        const ordemTurmas = turmas.filter(t => porTurma.has(t.nome)).sort((a, b) => a.pct - b.pct);
        for (const t of ordemTurmas) {
          const rot = `Turma: ${INFO_FAIXA[t.faixa].rotulo.toLowerCase()} (${fmtPct(t.pct)})`;
          subtitulo(pdf, t.nome, yy => selo(pdf, t.faixa, pdf.W - pdf.m.d - pdf.largura(rot, 7.6, true) - 9, yy + 0.8, { texto: rot, tamanho: 7.6 }));
          tabelaDisciplinas(pdf, porTurma.get(t.nome), t.meta);
          pdf.y += 2;
        }
      }
      if (comAgu.length) {
        algo = true;
        secao(pdf, `Aulas aguardando confirmação (${fmtNum(r.agu)} h)`, 'Registros feitos pelos professores que ainda dependem de confirmação da coordenação.');
        pdf.tabela({ colunas: [{ titulo: 'Turma' }, { titulo: 'Etapa', largura: 34 }, { titulo: 'Aguardando (h)', largura: 26, alinhar: 'direita', negrito: true }],
          linhas: comAgu.map(t => [t.nome, t.etapa || '–', fmtNum(t.agu, 1)]), tamanho: 7.6 });
      }
      if (profRisco.length) {
        algo = true;
        secao(pdf, `Docentes em risco (${profRisco.length})`, 'Professores com menos de 70% da carga horária esperada registrada.');
        tabelaDocentes(pdf, profRisco);
      }
      if (alunos.length) {
        algo = true;
        secao(pdf, `Alunos em risco de evasão (${alunos.length})`);
        tabelaAlunos(pdf, alunos);
      }
      if (!algo) { pdf.y += 2; pdf.paragrafo('Nenhuma pendência encontrada para esta unidade com as metas e a modalidade escolhidas.', { tamanho: 9.5, cor: COR.tinta2 }); }
      if (o.escola || idx === resumos.length - 1) {
        observacoes(pdf, o.observacoes);
        assinaturas(pdf, o, o.escola ? ['Gestão da unidade escolar', 'Assinatura e carimbo'] : [`Gerência da ${db.gre}`, NOME_GERENTE]);
      }
    });
    return { bytes: await fecharPdf(pdf, db, o, 'Relatório de pendências'), partesNome: ['Pendencias', o.escola ? unidades[0].exibicao : 'Todas as unidades'] };
  },

  async panorama(db, o, codigo) {
    const g = resumoGre(db, o.modalidade, o.metas);
    if (!g.resumos.length) throw new Error('não há turmas nesta modalidade');
    const complementares = !(o.modalidade === 'eja' || o.modalidade === 'alfabetiza');
    const pdf = await novoPdf(db, { titulo: `Panorama do registro de aulas da ${db.gre}`, subtitulo: `${rotuloModalidade(o.modalidade)}. Metas: regular ${fmtPct(o.metas.regular, 0)}, EJA e Alfabetiza ${fmtPct(o.metas.eja, 0)}`, codigo, paisagem: true });
    // destaque
    const w = pdf.texto(fmtPct(g.pct), pdf.m.e, pdf.y + 11, { tamanho: 30, negrito: true });
    pdf.texto(`das aulas previstas foram confirmadas nas ${g.resumos.length} unidades da ${db.gre}.`, pdf.m.e + w + 5, pdf.y + 5.5, { tamanho: 11, cor: COR.tinta2 });
    const d = g.pct - g.meta;
    const ws = selo(pdf, g.faixa, pdf.m.e + w + 5, pdf.y + 10.5, { tamanho: 8.4 });
    pdf.texto(d < 0 ? `Faltam ${fmtPontos(d)} para a meta de ${fmtPct(g.meta, 0)}.` : `Está ${fmtPontos(d)} acima da meta de ${fmtPct(g.meta, 0)}.`, pdf.m.e + w + 5 + ws + 3, pdf.y + 11.6, { tamanho: 9.5, cor: COR.tinta2 });
    pdf.y += 17;
    const kp = [['CH prevista', fmtNum(g.total), 'horas'], ['Aulas confirmadas', fmtNum(g.conf), fmtPct(g.pct)], ['Aguardando confirmação', fmtNum(g.agu), 'horas'],
      ['Disciplinas em risco', fmtNum(somar(g.resumos, r => r.discRisco)), `e ${fmtNum(somar(g.resumos, r => r.discAtencao))} em atenção`]];
    if (complementares) kp.push(['Docentes em risco', fmtNum(g.docentesRisco), `de ${fmtNum(g.docentesTotal)}`], ['Alunos em risco', fmtNum(g.alunosRisco), 'evasão']);
    caixas(pdf, kp);
    if (o.graficos) {
      secao(pdf, 'Onde está cada escola em relação à meta', 'Cada símbolo é uma unidade. A faixa colorida sob o eixo mostra onde começa cada situação.');
      regua(pdf, { itens: g.resumos.map(r => ({ pct: r.pct, faixa: r.faixa })), meta: g.meta, media: g.pct, rotuloMedia: db.gre });
      legendaFaixas(pdf, g.contagem);
    }
    secao(pdf, 'Ranking das escolas', 'Percentual de aulas confirmadas sobre a carga horária prevista, por modalidade.');
    const ord = [...g.resumos].sort((a, b) => b.pct - a.pct);
    const pctMod = (u, m) => { const x = resumoUnidade(db, u, m, o.metas); return x.temModalidade ? fmtPct(x.pct) : '–'; };
    pdf.tabela({
      colunas: [{ titulo: 'Pos.', largura: 10, alinhar: 'centro' }, { titulo: 'Unidade' }, { titulo: 'Percentual', largura: 34 }, { titulo: 'Situação', largura: 25 },
        { titulo: 'Regular', largura: 16, alinhar: 'direita' }, { titulo: 'EJA', largura: 16, alinhar: 'direita' }, { titulo: 'Alfabetiza', largura: 17, alinhar: 'direita' },
        { titulo: 'Aguard. (h)', largura: 17, alinhar: 'direita' }, { titulo: 'Disc. em risco', largura: 17, alinhar: 'direita' },
        ...(complementares ? [{ titulo: 'Docentes em risco', largura: 18, alinhar: 'direita' }, { titulo: 'Alunos em risco', largura: 17, alinhar: 'direita' }] : [])],
      linhas: ord.map((r, i) => [String(i + 1), r.u.exibicao, fmtPct(r.pct), INFO_FAIXA[r.faixa].rotulo, pctMod(r.u, 'regular'), pctMod(r.u, 'eja'), pctMod(r.u, 'alfabetiza'),
        r.agu ? fmtNum(r.agu) : '–', String(r.discRisco), ...(complementares ? [String(r.contaProf.risco), String(r.evasao.length)] : [])]),
      tamanho: 7.6,
      celula: (i, j, c) => j === 2 ? celulaPct(pdf, c, ord[i].pct, ord[i].meta, ord[i].faixa) : j === 3 ? celulaSituacao(pdf, c, ord[i].faixa, INFO_FAIXA[ord[i].faixa].rotulo) : false
    });
    if (o.graficos && db.gres?.linhas?.length) {
      const { meses, linhas: ls, parcial } = db.gres;
      const ip = meses.indexOf(parcial);
      const alvo = ls.find(l => l.gre.replace(/\D/g, '') === db.gre.replace(/\D/g, ''));
      const media = meses.map((m, i) => { const v = ls.map(l => l.vals[i]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
      secao(pdf, `${db.gre} mês a mês`, 'Carga horária registrada sobre a esperada em cada mês, comparada com as demais GREs do estado (planilha da SEDUC, todas as modalidades).');
      linhas(pdf, { meses, parcial: ip, altura: 58, series: [
        ...ls.filter(l => l !== alvo).map((l, i) => ({ vals: l.vals, tipo: 'contexto', legenda: i === 0 ? 'Demais GREs' : null })),
        { vals: media, tipo: 'media', legenda: 'Média das GREs' },
        ...(alvo ? [{ vals: alvo.vals, tipo: 'destaque', legenda: alvo.gre }] : [])] });
      if (alvo) {
        const posicao = i => { const ordm = ls.map(l => l.vals[i]).filter(v => v != null).sort((a, b) => b - a); return alvo.vals[i] == null ? '–' : `${ordm.indexOf(alvo.vals[i]) + 1}º de ${ordm.length}`; };
        pdf.tabela({
          colunas: [{ titulo: 'Mês', largura: 34 }, ...meses.map((m, i) => ({ titulo: mesCurto(m) + (i === ip ? '*' : ''), alinhar: 'centro' }))],
          linhas: [[alvo.gre, ...meses.map((m, i) => fmtPct(alvo.vals[i]))], ['Posição', ...meses.map((m, i) => posicao(i))], ['Média das GREs', ...meses.map((m, i) => fmtPct(media[i]))]],
          tamanho: 7.2, tamanhoCab: 7.2
        });
      }
    }
    secao(pdf, 'Onde agir primeiro');
    const agu = ord.filter(r => r.agu > 0).sort((a, b) => b.agu - a.agu).slice(0, 8);
    if (agu.length) {
      subtitulo(pdf, 'Mais horas aguardando confirmação da coordenação');
      pdf.tabela({ colunas: [{ titulo: 'Unidade' }, { titulo: 'Turmas com pendência', largura: 34, alinhar: 'direita' }, { titulo: 'Aguardando (h)', largura: 30, alinhar: 'direita', negrito: true }],
        linhas: agu.map(r => [r.u.exibicao, String(r.turmas.filter(t => t.agu > 0).length), fmtNum(r.agu, 1)]), tamanho: 7.8 });
    }
    const piores = g.resumos.flatMap(r => turmasComFaixa(r, o.metas).map(t => ({ t, r }))).filter(x => x.t.pct < x.t.meta).sort((a, b) => (a.t.pct - a.t.meta) - (b.t.pct - b.t.meta)).slice(0, 12);
    if (piores.length) {
      subtitulo(pdf, 'Turmas mais distantes da meta');
      pdf.tabela({ colunas: [{ titulo: 'Turma' }, { titulo: 'Unidade', largura: 82 }, { titulo: 'Percentual', largura: 34 }, { titulo: 'Meta', largura: 16, alinhar: 'direita' }, { titulo: 'Situação', largura: 25 }],
        linhas: piores.map(x => [x.t.nome, x.r.u.exibicao, fmtPct(x.t.pct), fmtPct(x.t.meta, 0), INFO_FAIXA[x.t.faixa].rotulo]), tamanho: 7.6,
        celula: (i, j, c) => j === 2 ? celulaPct(pdf, c, piores[i].t.pct, piores[i].t.meta, piores[i].t.faixa) : j === 4 ? celulaSituacao(pdf, c, piores[i].t.faixa, INFO_FAIXA[piores[i].t.faixa].rotulo) : false });
    }
    observacoes(pdf, o.observacoes);
    assinaturas(pdf, o, [`Gerência da ${db.gre}`, NOME_GERENTE]);
    return { bytes: await fecharPdf(pdf, db, o, `Panorama — ${db.gre}`), partesNome: ['Panorama', db.gre] };
  },

  async docentes(db, o, codigo) {
    let lista = db.professores.filter(p => !o.escola || p.unidade === o.escola);
    if (o.somentePendentes) lista = lista.filter(p => p.faixa === 'risco' || p.faixa === 'atencao');
    if (!lista.length) throw new Error('não há docentes com esses filtros');
    const u = o.escola ? db.porId.get(o.escola) : null;
    const pdf = await novoPdf(db, { titulo: 'Registros dos docentes', subtitulo: u ? u.exibicao : `Todas as unidades da ${db.gre}`, codigo });
    const c = { risco: 0, atencao: 0, conforme: 0, acima: 0 };
    for (const p of lista) c[p.faixa]++;
    caixas(pdf, [['Docentes', fmtNum(lista.length), o.somentePendentes ? 'risco e atenção' : 'no relatório'], ...FAIXAS.map(f => [INFO_FAIXA_PROF[f].rotulo, fmtNum(c[f]), INFO_FAIXA_PROF[f].limites])]);
    const grupos = [...agrupar(lista, p => p.unidade || 'sem')].map(([id, ps]) => ({ u: db.porId.get(id), ps: ps.sort((a, b) => a.pct - b.pct) }))
      .sort((a, b) => (a.u?.nome || 'ZZZ').localeCompare(b.u?.nome || 'ZZZ', 'pt-BR'));
    for (const gr of grupos) {
      secao(pdf, gr.u ? gr.u.exibicao : 'Sem escola identificada', `${gr.ps.length} docente(s). ${gr.ps.filter(p => p.faixa === 'risco').length} em risco.`);
      tabelaDocentes(pdf, gr.ps);
    }
    observacoes(pdf, o.observacoes);
    assinaturas(pdf, o, u ? ['Gestão da unidade escolar', 'Assinatura e carimbo'] : [`Gerência da ${db.gre}`, NOME_GERENTE]);
    return { bytes: await fecharPdf(pdf, db, o, 'Registros dos docentes'), partesNome: ['Docentes', u ? u.exibicao : 'Todas as unidades'] };
  },

  async evasao(db, o, codigo) {
    const lista = alunosDoRelatorio(db, o);
    if (!lista.length) throw new Error('não há alunos com esses filtros');
    const u = o.escola ? db.porId.get(o.escola) : null;
    const pdf = await novoPdf(db, { titulo: 'Alunos em risco de evasão', subtitulo: descreverEscopo(db, o), codigo, paisagem: true });
    const c = Object.fromEntries(CATEGORIAS_EVASAO.map(k => [k, lista.filter(a => a.categoria === k).length]));
    const escolas = new Set(lista.map(a => a.unidade || a.escola)).size;
    caixas(pdf, [['Alunos', fmtNum(lista.length), `em ${escolas} escola(s)`], ...CATEGORIAS_EVASAO.map(k => [INFO_EVASAO[k].rotulo, fmtNum(c[k]), fmtPct(c[k] / lista.length * 100, 0)])]);
    if (!u) {
      secao(pdf, 'Por escola');
      const porEscola = [...agrupar(lista, a => a.escolaExibicao)].map(([nome, as]) => ({ nome, as })).sort((a, b) => b.as.length - a.as.length || a.nome.localeCompare(b.nome, 'pt-BR'));
      pdf.tabela({ colunas: [{ titulo: 'Escola' }, { titulo: 'Total', largura: 18, alinhar: 'direita', negrito: true }, ...CATEGORIAS_EVASAO.map(k => ({ titulo: INFO_EVASAO[k].rotulo, largura: 30, alinhar: 'direita' }))],
        linhas: porEscola.map(e => [e.nome, String(e.as.length), ...CATEGORIAS_EVASAO.map(k => String(e.as.filter(a => a.categoria === k).length))]), tamanho: 7.8 });
    }
    secao(pdf, 'Relação nominal', u ? 'Ordenada pela classificação (mais graves primeiro) e pelo nome do aluno.' : 'Ordenada por escola, pela classificação (mais graves primeiro) e pelo nome do aluno.');
    tabelaAlunos(pdf, lista.sort((a, b) => (u ? 0 : a.escolaExibicao.localeCompare(b.escolaExibicao, 'pt-BR')) || ordemEvasao(a, b)), { comEscola: !u, numerar: true });
    secao(pdf, 'Como ler as classificações');
    pdf.paragrafo('Alunos críticos: estudantes identificados com risco de abandono escolar ou com registro de inatividade. Risco de abandono (altíssimo, alto ou sem nível informado): alunos com notas baixas, baixa frequência ou poucos registros de notas e frequência no sistema. Inativos: matrícula já em situação de inatividade, por exclusão, desistência ou abandono.', { tamanho: 8.4, cor: COR.tinta2 });
    observacoes(pdf, o.observacoes);
    assinaturas(pdf, o, u ? ['Gestão da unidade escolar', 'Assinatura e carimbo'] : [`Gerência da ${db.gre}`, NOME_GERENTE]);
    return { bytes: await fecharPdf(pdf, db, o, 'Alunos em risco de evasão'), partesNome: ['Alunos em risco', u ? u.exibicao : 'Todas as unidades'] };
  },

  async evolucao(db, o, codigo) {
    if (!db.gres?.linhas?.length) throw new Error('a planilha geral da SEDUC não foi enviada');
    const { meses, linhas: ls, parcial, etapas } = db.gres;
    const ip = meses.indexOf(parcial);
    const completos = meses.map((m, i) => i).filter(i => i !== ip);
    const ult = completos[completos.length - 1];
    const alvo = ls.find(l => l.gre.replace(/\D/g, '') === db.gre.replace(/\D/g, ''));
    const mediaDe = vals => { const v = completos.map(i => vals[i]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const pdf = await novoPdf(db, { titulo: 'Evolução mensal do registro de aulas', subtitulo: `${db.gre} e demais GREs, escolas e etapas`, codigo, paisagem: true });
    const anual = ls.map(l => ({ gre: l.gre, media: mediaDe(l.vals), ultimo: l.vals[ult] })).sort((a, b) => (b.media ?? -1) - (a.media ?? -1));
    const posUlt = l => { const o2 = ls.map(x => x.vals[ult]).filter(v => v != null).sort((a, b) => b - a); return l.ultimo == null ? '–' : `${o2.indexOf(l.ultimo) + 1}º`; };
    if (alvo) {
      const pa = anual.findIndex(a => a.gre === alvo.gre) + 1;
      caixas(pdf, [[`${alvo.gre} em ${mesLongo(meses[ult])}`, fmtPct(alvo.vals[ult]), 'último mês completo'], [`Posição em ${mesCurto(meses[ult], true)}`, posUlt({ ultimo: alvo.vals[ult] }), `de ${ls.length} GREs`],
        ['Média anual', fmtPct(mediaDe(alvo.vals)), 'meses completos'], ['Posição anual', `${pa}º`, `de ${ls.length} GREs`]]);
    }
    const media = meses.map((m, i) => { const v = ls.map(l => l.vals[i]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
    secao(pdf, `${db.gre} comparada às demais GREs`);
    linhas(pdf, { meses, parcial: ip, altura: 62, series: [
      ...ls.filter(l => l !== alvo).map((l, i) => ({ vals: l.vals, tipo: 'contexto', legenda: i === 0 ? 'Demais GREs' : null })),
      { vals: media, tipo: 'media', legenda: 'Média das GREs' }, ...(alvo ? [{ vals: alvo.vals, tipo: 'destaque', legenda: alvo.gre }] : [])] });
    secao(pdf, 'Ranking anual das GREs', 'Média dos meses completos.');
    pdf.tabela({ colunas: [{ titulo: 'Pos.', largura: 12, alinhar: 'centro' }, { titulo: 'GRE' }, { titulo: 'Média anual', largura: 30, alinhar: 'direita', negrito: true }, { titulo: `${mesLongo(meses[ult])}`, largura: 40, alinhar: 'direita' }, { titulo: `Posição em ${mesCurto(meses[ult])}`, largura: 30, alinhar: 'direita' }],
      linhas: anual.map((a, i) => [`${i + 1}º`, a.gre, fmtPct(a.media), fmtPct(a.ultimo), posUlt(a)]), tamanho: 7.8,
      fundoLinha: i => alvo && anual[i].gre === alvo.gre ? COR.azulClaro : (i % 2 ? '#f4f6f9' : null) });
    if (db.mensal) {
      secao(pdf, 'Escolas mês a mês', 'Carga horária registrada sobre a esperada em cada mês (planilha da SEDUC).');
      const ms = db.mensal.meses, ipm = ms.indexOf(parcial);
      const ultm = ms.map((m, i) => i).filter(i => i !== ipm).pop();
      const lsE = db.unidades.filter(u => u.serie).map(u => ({ rotulo: u.exibicao, vals: pctSerie(u.serie) })).sort((a, b) => (b.vals[ultm] ?? -1) - (a.vals[ultm] ?? -1));
      lsE.push({ rotulo: `Total da ${db.gre}`, vals: pctSerie(db.mensal.gre), total: true });
      calor(pdf, { linhas: lsE, meses: ms, parcial: ipm, largRotulo: 70 });
    }
    if (etapas?.length) {
      secao(pdf, `Etapas da ${db.gre} mês a mês`, 'Percentual por etapa do Censo (aba "Geral" da planilha da SEDUC).');
      calor(pdf, { linhas: etapas.map(e => ({ rotulo: e.etapa, vals: e.vals })), meses, parcial: ip, rotulo: 'Etapa', largRotulo: 50 });
    }
    observacoes(pdf, o.observacoes);
    assinaturas(pdf, o, [`Gerência da ${db.gre}`, NOME_GERENTE]);
    return { bytes: await fecharPdf(pdf, db, o, 'Evolução mensal'), partesNome: ['Evolucao mensal', db.gre] };
  }
};

export function alunosDoRelatorio(db, o) {
  let lista = db.evasao.filter(a => !o.escola || a.unidade === o.escola);
  const f = o.filtroEvasao;
  if (f) {
    const q = norm(f.busca || '');
    lista = lista.filter(a => {
      if (f.escola && (a.unidade || 'sem:' + a.escola) !== f.escola) return false;
      if (f.categoria && f.categoria !== 'todas' && a.categoria !== f.categoria) return false;
      if (q && !norm([a.aluno, a.ra, a.etapa, a.escola, a.situacao].join(' ')).includes(q)) return false;
      return true;
    });
  }
  return [...lista];
}

/* ------------------------------------------------------------------ Excel */

function cabecalhoXlsx(db, o, tituloRel, escopo) {
  return {
    titulo: `${tituloRel} — ${escopo}`,
    subtitulo: [`${db.gre}. Emitido em ${fmtDataHora(new Date())}. Dados processados em ${fmtDataHora(db.geradoEm)}.`,
      `Metas: regular ${o.metas.regular}%, EJA e Alfabetiza ${o.metas.eja}%. Modalidade: ${rotuloModalidade(o.modalidade)}.`]
  };
}

const COLS_RESUMO = [{ titulo: 'Unidade', largura: 46 }, { titulo: 'INEP', largura: 11 }, { titulo: 'Percentual', tipo: 'pct', largura: 12, situacao: true }, { titulo: 'Situação', largura: 15, situacao: true },
  { titulo: 'CH prevista', tipo: 'inteiro', largura: 12 }, { titulo: 'Confirmadas', tipo: 'decimal', largura: 12 }, { titulo: 'Aguardando (h)', tipo: 'decimal', largura: 14 },
  { titulo: 'Turmas', tipo: 'inteiro', largura: 9 }, { titulo: 'Disciplinas em risco', tipo: 'inteiro', largura: 12 }, { titulo: 'Disciplinas em atenção', tipo: 'inteiro', largura: 12 },
  { titulo: 'Regular', tipo: 'pct', largura: 10 }, { titulo: 'EJA', tipo: 'pct', largura: 10 }, { titulo: 'Alfabetiza', tipo: 'pct', largura: 11 },
  { titulo: 'Docentes', tipo: 'inteiro', largura: 10 }, { titulo: 'Docentes em risco', tipo: 'inteiro', largura: 11 }, { titulo: 'Alunos em risco', tipo: 'inteiro', largura: 11 }];

function linhaResumo(db, r, o) {
  const pm = m => { const x = resumoUnidade(db, r.u, m, o.metas); return x.temModalidade ? x.pct : null; };
  return [r.u.exibicao, r.u.inep, r.pct, INFO_FAIXA[r.faixa].rotulo, r.total, r.conf, r.agu, r.turmas.length, r.discRisco, r.discAtencao, pm('regular'), pm('eja'), pm('alfabetiza'),
    r.professores.length, r.contaProf.risco, r.evasao.length];
}

const COLS_TURMAS = [{ titulo: 'Unidade', largura: 40 }, { titulo: 'Turma', largura: 48 }, { titulo: 'Etapa', largura: 20 }, { titulo: 'Modalidade', largura: 12 }, { titulo: 'CH prevista', tipo: 'inteiro', largura: 12 },
  { titulo: 'Confirmadas', tipo: 'decimal', largura: 12 }, { titulo: 'Aguardando (h)', tipo: 'decimal', largura: 13 }, { titulo: 'Percentual', tipo: 'pct', largura: 12, situacao: true }, { titulo: 'Meta', tipo: 'pct', largura: 8 }, { titulo: 'Situação', largura: 15, situacao: true }];
const COLS_DISC = [{ titulo: 'Unidade', largura: 40 }, { titulo: 'Turma', largura: 44 }, { titulo: 'Modalidade', largura: 12 }, { titulo: 'Disciplina', largura: 36 }, { titulo: 'CH prevista', tipo: 'inteiro', largura: 12 },
  { titulo: 'Confirmadas', tipo: 'decimal', largura: 12 }, { titulo: 'Aguardando (h)', tipo: 'decimal', largura: 13 }, { titulo: 'Faltam p/ meta (aulas)', tipo: 'inteiro', largura: 13 }, { titulo: 'Percentual', tipo: 'pct', largura: 12, situacao: true }, { titulo: 'Situação', largura: 15, situacao: true }];
const COLS_PROF = [{ titulo: 'Unidade', largura: 42 }, { titulo: 'Docente', largura: 40 }, { titulo: 'CH registrada', tipo: 'decimal', largura: 13 }, { titulo: 'CH esperada', tipo: 'decimal', largura: 13 },
  { titulo: 'Percentual', tipo: 'pct', largura: 12, situacao: true }, { titulo: 'Situação', largura: 24, situacao: true }];
const COLS_ALUNOS = [{ titulo: 'Unidade', largura: 42 }, { titulo: 'Aluno', largura: 40 }, { titulo: 'Etapa', largura: 22 }, { titulo: 'RA', largura: 15 }, { titulo: 'Classificação', largura: 24, situacao: true }, { titulo: 'Situação', largura: 14 }];
const sitEv = c => c === 'inativo' ? 'inativo' : c === 'altissimo' ? 'risco' : c === 'alto' ? 'atencao' : null;

function abasEscolaDetalhe(p, db, resumos, o) {
  const turmas = resumos.flatMap(r => turmasComFaixa(r, o.metas).map(t => ({ t, r })));
  p.adicionarAba('Turmas', { colunas: COLS_TURMAS, linhas: turmas.map(({ t, r }) => [r.u.exibicao, t.nome, t.etapa || '', rotuloModCurto(t.mod), t.total, t.conf, t.agu, t.pct, t.meta, INFO_FAIXA[t.faixa].rotulo]), situacao: i => turmas[i].t.faixa });
  const disc = turmas.flatMap(({ t, r }) => disciplinasDe(t).map(d => ({ d, r, t })));
  p.adicionarAba('Disciplinas', { colunas: COLS_DISC, linhas: disc.map(({ d, r, t }) => [r.u.exibicao, t.nome, rotuloModCurto(t.mod), titulo(d.nome), d.ch, d.conf, d.agu, d.faltam, d.pct, INFO_FAIXA[d.faixa].rotulo]), situacao: i => disc[i].d.faixa });
}

function abaDocentes(p, db, lista) {
  const ord = [...lista].sort((a, b) => (db.porId.get(a.unidade)?.nome || '').localeCompare(db.porId.get(b.unidade)?.nome || '', 'pt-BR') || a.pct - b.pct);
  p.adicionarAba('Docentes', { colunas: COLS_PROF, linhas: ord.map(x => [db.porId.get(x.unidade)?.exibicao || titulo(x.escola), x.exibicao, x.reg, x.esp, x.pct, INFO_FAIXA_PROF[x.faixa].rotulo]), situacao: i => ord[i].faixa });
}

function abaAlunos(p, lista) {
  const ord = [...lista].sort((a, b) => a.escolaExibicao.localeCompare(b.escolaExibicao, 'pt-BR') || ordemEvasao(a, b));
  p.adicionarAba('Alunos em risco', { colunas: COLS_ALUNOS, linhas: ord.map(a => [a.escolaExibicao, a.exibicao, a.etapa, a.ra, INFO_EVASAO[a.categoria].rotulo, a.situacao]), situacao: i => sitEv(ord[i].categoria) });
}

function abaMensalEscolas(p, db, unidades) {
  if (!db.mensal) return;
  const ms = db.mensal.meses;
  const cols = [{ titulo: 'Unidade', largura: 44 }, ...ms.map(m => ({ titulo: mesCurto(m, true) + (m === db.gres?.parcial ? ' (parcial)' : ''), tipo: 'pct', largura: 10 })),
    ...ms.map(m => ({ titulo: `Esperada ${mesCurto(m, true)}`, tipo: 'decimal', largura: 11 })), ...ms.map(m => ({ titulo: `Registrada ${mesCurto(m, true)}`, tipo: 'decimal', largura: 11 }))];
  const ls = unidades.filter(u => u.serie).map(u => [u.exibicao, ...pctSerie(u.serie), ...u.serie.e, ...u.serie.r]);
  if (unidades.length > 1) ls.push([`Total da ${db.gre}`, ...pctSerie(db.mensal.gre), ...db.mensal.gre.e, ...db.mensal.gre.r]);
  p.adicionarAba('Mês a mês', { titulo: 'Carga horária registrada sobre a esperada, por mês (SEDUC)', colunas: cols, linhas: ls });
}

function abaGres(p, db) {
  if (!db.gres?.linhas?.length) return;
  const { meses, linhas: ls, parcial, etapas } = db.gres;
  p.adicionarAba('GREs mês a mês', { colunas: [{ titulo: 'GRE', largura: 12 }, ...meses.map(m => ({ titulo: mesCurto(m, true) + (m === parcial ? ' (parcial)' : ''), tipo: 'pct', largura: 10 }))], linhas: ls.map(l => [l.gre, ...l.vals]) });
  if (etapas?.length) p.adicionarAba(`Etapas ${db.gre}`, { colunas: [{ titulo: 'Etapa', largura: 24 }, ...meses.map(m => ({ titulo: mesCurto(m, true), tipo: 'pct', largura: 10 }))], linhas: etapas.map(e => [e.etapa, ...e.vals]) });
}

const XLSX = {
  async ranking(db, o) {
    const g = resumoGre(db, o.modalidade, o.metas);
    const p = new PastaExcel({ titulo: `Ranking das escolas — ${db.gre}`, autor: o.responsavel });
    const ord = [...g.resumos].sort((a, b) => b.pct - a.pct);
    p.adicionarAba('Ranking', { ...cabecalhoXlsx(db, o, 'Ranking das escolas', db.gre), colunas: [{ titulo: 'Posição', tipo: 'inteiro', largura: 9 }, ...COLS_RESUMO], linhas: ord.map((r, i) => [i + 1, ...linhaResumo(db, r, o)]), situacao: i => ord[i].faixa });
    return { bytes: await p.gerar(), partesNome: ['Ranking das escolas', db.gre] };
  },
  async gres(db, o) {
    if (!db.gres?.linhas?.length) throw new Error('a planilha geral da SEDUC não foi enviada');
    const { meses, anual, parcial, periodo, comparar } = resumoGres(db);
    const p = new PastaExcel({ titulo: `Ranking das GREs — ${db.gre}`, autor: o.responsavel });
    const rotMes = c => c.media ? 'Média do ano' : mesCurto(c.mes, true) + (c.parcial ? ' (parcial)' : '');
    const subtitulo = [`Percentual de carga horária registrada sobre a esperada (planilha geral da SEDUC). Emitido em ${fmtDataHora(new Date())}. Dados processados em ${fmtDataHora(db.geradoEm)}.`,
      `A média do ano considera os meses completos (${periodo})${parcial ? `; ${mesLongo(parcial.mes)} está em andamento` : ''}. A ${db.gre} aparece destacada.`];
    const marca = (v, alvo) => alvo ? { v, destaque: true } : v;
    const valores = new Map(db.gres.linhas.map(l => [l.gre, l.vals]));
    const posicao = meses.map(c => new Map(c.linhas.filter(l => l.v != null).map(l => [l.gre, l.pos])));
    p.adicionarAba('Ranking anual', {
      titulo: `Ranking anual das GREs — ${db.gre}`, subtitulo,
      colunas: [{ titulo: 'Posição', tipo: 'inteiro', largura: 9 }, { titulo: 'GRE', largura: 11 }, { titulo: 'Média do ano', tipo: 'pct', largura: 12 },
        { titulo: 'Melhor posição', tipo: 'inteiro', largura: 10 }, { titulo: 'Pior posição', tipo: 'inteiro', largura: 10 },
        ...meses.map(c => ({ titulo: rotMes(c), tipo: 'pct', largura: c.parcial ? 14 : 10 }))],
      linhas: anual.linhas.map(l => {
        const ps = meses.map((c, i) => c.parcial ? null : posicao[i].get(l.gre)).filter(x => x != null);
        return [l.pos, l.gre, l.v, ps.length ? Math.min(...ps) : null, ps.length ? Math.max(...ps) : null, ...valores.get(l.gre)].map(v => marca(v, l.alvo));
      })
    });
    const todos = [...meses, anual];
    const nPos = Math.max(...todos.map(c => c.linhas.length));
    p.adicionarAba('Ranking por mês', {
      titulo: `Ranking das GREs em cada mês — ${db.gre}`, subtitulo,
      colunas: [{ titulo: 'Posição', tipo: 'inteiro', largura: 9 }, ...todos.flatMap(c => [{ titulo: `${rotMes(c)}: GRE`, largura: c.parcial ? 13 : 11 }, { titulo: `${rotMes(c)}: %`, tipo: 'pct', largura: c.parcial ? 13 : 10 }])],
      linhas: Array.from({ length: nPos }, (_, i) => [i + 1, ...todos.flatMap(c => { const l = c.linhas[i]; return l ? [marca(l.gre, l.alvo), marca(l.v, l.alvo)] : [null, null]; })])
    });
    p.adicionarAba('Posições mês a mês', {
      titulo: `Posição de cada GRE mês a mês — ${db.gre}`, subtitulo,
      colunas: [{ titulo: 'Posição anual', tipo: 'inteiro', largura: 10 }, { titulo: 'GRE', largura: 11 }, ...meses.map(c => ({ titulo: rotMes(c), tipo: 'inteiro', largura: c.parcial ? 14 : 9 }))],
      linhas: anual.linhas.map(l => [l.pos, l.gre, ...meses.map((c, i) => posicao[i].get(l.gre) ?? null)].map(v => marca(v, l.alvo)))
    });
    const colunas = [...meses, anual];
    p.adicionarAba(`${db.gre} mês a mês`.slice(0, 31), {
      titulo: `${db.gre} comparada ao 1º lugar e à média das GREs`, subtitulo,
      colunas: [{ titulo: 'Mês', largura: 16 }, { titulo: `Percentual da ${db.gre}`, tipo: 'pct', largura: 13 }, { titulo: `Posição da ${db.gre}`, tipo: 'inteiro', largura: 11 },
        { titulo: '1º lugar', largura: 11 }, { titulo: 'Percentual do 1º lugar', tipo: 'pct', largura: 13 }, { titulo: 'Distância para o 1º (pontos)', tipo: 'decimal', largura: 14 },
        { titulo: `Média das ${db.gres.linhas.length} GREs`, tipo: 'pct', largura: 12 }, { titulo: 'Diferença para a média (pontos)', tipo: 'decimal', largura: 15 }],
      linhas: colunas.map(c => { const x = comparar(c), r2 = v => v == null ? null : Math.round(v * 100) / 100; return [rotMes(c), x.v, x.pos, x.primeiro, x.vPrimeiro, r2(x.distPrimeiro), x.media, r2(x.distMedia)]; })
    });
    return { bytes: await p.gerar(), partesNome: ['Ranking das GREs', db.gre] };
  },
  async panorama(db, o) {
    const g = resumoGre(db, o.modalidade, o.metas);
    const p = new PastaExcel({ titulo: `Panorama — ${db.gre}`, autor: o.responsavel });
    const ord = [...g.resumos].sort((a, b) => b.pct - a.pct);
    p.adicionarAba('Ranking', { ...cabecalhoXlsx(db, o, 'Ranking das escolas', db.gre), colunas: [{ titulo: 'Posição', tipo: 'inteiro', largura: 9 }, ...COLS_RESUMO], linhas: ord.map((r, i) => [i + 1, ...linhaResumo(db, r, o)]), situacao: i => ord[i].faixa });
    const piores = g.resumos.flatMap(r => turmasComFaixa(r, o.metas).map(t => ({ t, r }))).filter(x => x.t.pct < x.t.meta).sort((a, b) => (a.t.pct - a.t.meta) - (b.t.pct - b.t.meta));
    p.adicionarAba('Turmas abaixo da meta', { colunas: COLS_TURMAS, linhas: piores.map(({ t, r }) => [r.u.exibicao, t.nome, t.etapa || '', rotuloModCurto(t.mod), t.total, t.conf, t.agu, t.pct, t.meta, INFO_FAIXA[t.faixa].rotulo]), situacao: i => piores[i].t.faixa });
    abaGres(p, db);
    return { bytes: await p.gerar(), partesNome: ['Panorama', db.gre] };
  },
  async escola(db, o) {
    const u = db.porId.get(o.escola);
    if (!u) throw new Error('escola não encontrada');
    const r = resumoUnidade(db, u, o.modalidade, o.metas);
    const p = new PastaExcel({ titulo: `Relatório da escola — ${u.exibicao}`, autor: o.responsavel });
    p.adicionarAba('Resumo', { ...cabecalhoXlsx(db, o, 'Relatório da escola', u.exibicao), colunas: COLS_RESUMO, linhas: [linhaResumo(db, r, o)], situacao: () => r.faixa });
    abasEscolaDetalhe(p, db, [r], o);
    abaDocentes(p, db, r.professores);
    abaAlunos(p, r.evasao);
    abaMensalEscolas(p, db, [u]);
    return { bytes: await p.gerar(), partesNome: ['Relatorio da escola', u.exibicao] };
  },
  async pendencias(db, o) {
    const unidades = o.escola ? [db.porId.get(o.escola)].filter(Boolean) : db.unidades;
    const resumos = unidades.map(u => resumoUnidade(db, u, o.modalidade, o.metas)).filter(r => r.temModalidade);
    const p = new PastaExcel({ titulo: 'Pendências', autor: o.responsavel });
    const disc = resumos.flatMap(r => turmasComFaixa(r, o.metas).flatMap(t => disciplinasDe(t).filter(d => d.faixa === 'risco' || d.faixa === 'atencao').map(d => ({ d, t, r }))));
    p.adicionarAba('Disciplinas pendentes', { ...cabecalhoXlsx(db, o, 'Pendências', o.escola ? unidades[0].exibicao : 'Todas as unidades'), colunas: COLS_DISC,
      linhas: disc.map(({ d, t, r }) => [r.u.exibicao, t.nome, rotuloModCurto(t.mod), titulo(d.nome), d.ch, d.conf, d.agu, d.faltam, d.pct, INFO_FAIXA[d.faixa].rotulo]), situacao: i => disc[i].d.faixa });
    const agu = resumos.flatMap(r => r.turmas.filter(t => t.agu > 0).map(t => ({ t, r })));
    p.adicionarAba('Aguardando confirmação', { colunas: [{ titulo: 'Unidade', largura: 42 }, { titulo: 'Turma', largura: 50 }, { titulo: 'Etapa', largura: 20 }, { titulo: 'Aguardando (h)', tipo: 'decimal', largura: 14 }], linhas: agu.map(({ t, r }) => [r.u.exibicao, t.nome, t.etapa || '', t.agu]) });
    if (!(o.modalidade === 'eja' || o.modalidade === 'alfabetiza')) {
      abaDocentes(p, db, resumos.flatMap(r => r.professores.filter(x => x.faixa === 'risco')));
      abaAlunos(p, resumos.flatMap(r => r.evasao));
    }
    return { bytes: await p.gerar(), partesNome: ['Pendencias', o.escola ? unidades[0].exibicao : 'Todas as unidades'] };
  },
  async docentes(db, o) {
    let lista = db.professores.filter(x => !o.escola || x.unidade === o.escola);
    if (o.somentePendentes) lista = lista.filter(x => x.faixa === 'risco' || x.faixa === 'atencao');
    const p = new PastaExcel({ titulo: 'Registros dos docentes', autor: o.responsavel });
    abaDocentes(p, db, lista);
    return { bytes: await p.gerar(), partesNome: ['Docentes', o.escola ? db.porId.get(o.escola)?.exibicao : 'Todas as unidades'] };
  },
  async evasao(db, o) {
    const p = new PastaExcel({ titulo: 'Alunos em risco de evasão', autor: o.responsavel });
    const lista = alunosDoRelatorio(db, o);
    abaAlunos(p, lista);
    const porEscola = [...agrupar(lista, a => a.escolaExibicao)].map(([nome, as]) => [nome, as.length, ...CATEGORIAS_EVASAO.map(k => as.filter(a => a.categoria === k).length)]).sort((a, b) => b[1] - a[1]);
    p.adicionarAba('Por escola', { colunas: [{ titulo: 'Unidade', largura: 44 }, { titulo: 'Total', tipo: 'inteiro', largura: 9 }, ...CATEGORIAS_EVASAO.map(k => ({ titulo: INFO_EVASAO[k].rotulo, tipo: 'inteiro', largura: 16 }))], linhas: porEscola });
    return { bytes: await p.gerar(), partesNome: ['Alunos em risco', o.escola ? db.porId.get(o.escola)?.exibicao : 'Todas as unidades'] };
  },
  async evolucao(db, o) {
    const p = new PastaExcel({ titulo: 'Evolução mensal', autor: o.responsavel });
    abaMensalEscolas(p, db, db.unidades);
    abaGres(p, db);
    if (!p.abas.length) throw new Error('a planilha geral da SEDUC não foi enviada');
    return { bytes: await p.gerar(), partesNome: ['Evolucao mensal', db.gre] };
  },
  async base(db, o) {
    const p = new PastaExcel({ titulo: `Base completa — ${db.gre}`, autor: o.responsavel });
    const resumos = db.unidades.map(u => resumoUnidade(db, u, 'todos', o.metas)).filter(r => r.temModalidade).sort((a, b) => a.u.nome.localeCompare(b.u.nome, 'pt-BR'));
    p.adicionarAba('Escolas', { ...cabecalhoXlsx(db, { ...o, modalidade: 'todos' }, 'Base completa', db.gre), colunas: COLS_RESUMO, linhas: resumos.map(r => linhaResumo(db, r, o)), situacao: i => resumos[i].faixa });
    abasEscolaDetalhe(p, db, resumos, o);
    abaDocentes(p, db, db.professores);
    abaAlunos(p, db.evasao);
    abaMensalEscolas(p, db, db.unidades);
    abaGres(p, db);
    const excl = db.unidades.flatMap(u => u.excluidas.map(t => [u.exibicao, t.nome, rotuloModCurto(t.mod), t.motivo === 'concluida' ? 'Concluída (EJA/Alfabetiza)' : 'Sem registros', t.total, t.conf]));
    if (excl.length) p.adicionarAba('Turmas fora do cálculo', { colunas: [{ titulo: 'Unidade', largura: 42 }, { titulo: 'Turma', largura: 50 }, { titulo: 'Modalidade', largura: 12 }, { titulo: 'Motivo', largura: 26 }, { titulo: 'CH prevista', tipo: 'inteiro', largura: 12 }, { titulo: 'Confirmadas', tipo: 'decimal', largura: 12 }], linhas: excl });
    return { bytes: await p.gerar(), partesNome: ['Base completa', db.gre] };
  }
};

/** Exporta o histórico de relatórios em Excel. */
export async function exportarHistorico(db) {
  const lista = historico.listar();
  const p = new PastaExcel({ titulo: 'Histórico de relatórios', autor: db.gre });
  p.adicionarAba('Histórico', {
    titulo: `Histórico de relatórios emitidos neste navegador — ${db.gre}`, subtitulo: `Exportado em ${fmtDataHora(new Date())}`,
    colunas: [{ titulo: 'Número', largura: 18 }, { titulo: 'Emitido em', largura: 18 }, { titulo: 'Relatório', largura: 26 }, { titulo: 'Formato', largura: 9 }, { titulo: 'Escopo', largura: 44 },
      { titulo: 'Responsável', largura: 24 }, { titulo: 'Meta regular', tipo: 'inteiro', largura: 10 }, { titulo: 'Meta EJA', tipo: 'inteiro', largura: 10 }, { titulo: 'Dados de', largura: 18 }, { titulo: 'Observações', largura: 60 }],
    linhas: lista.map(h => [h.codigo, fmtDataHora(h.quando), h.titulo, (h.formato || '').toUpperCase(), h.escopo, h.responsavel || '', h.metas?.regular ?? null, h.metas?.eja ?? null, h.dadosDe ? fmtDataHora(h.dadosDe) : '', h.observacoes || ''])
  });
  baixar(new Blob([await p.gerar()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${nomeArquivo('Historico de relatorios - ' + fmtData(new Date()).replace(/\//g, '-'))}.xlsx`);
}
