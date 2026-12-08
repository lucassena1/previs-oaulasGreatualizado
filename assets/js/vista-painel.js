// Visão geral da 21ª GRE.

import { esc, fmtNum, fmtPct, fmtPontos, mesLongo, mesCurto, somar, armazenamento } from './util.js';
import { resumoGre, posicoes, mesesCompletos } from './dados.js';
import { FAIXAS, INFO_FAIXA, INFO_FAIXA_PROF, CATEGORIAS_EVASAO, INFO_EVASAO, rotuloModalidade, MODALIDADES, metaDe, faixa } from './regras.js';
import { desenharRegua, htmlRanking, htmlCartoesRanking, desenharLinhas, aoRedimensionar, iconeFaixa, seloFaixa, htmlSegmentos } from './graficos.js';
import { gerarRelatorio } from './relatorios.js';

export function seletorModalidade(atual) {
  return `<div class="segmentado" role="group" aria-label="Modalidade">${MODALIDADES.map(m =>
    `<button type="button" data-acao="modalidade" data-valor="${m.id}" aria-pressed="${m.id === atual}">${m.rotulo}</button>`).join('')}</div>`;
}

export function renderizar(el, ctx) {
  const { db, estado, metas } = ctx;
  const mod = estado.modalidade;
  const g = resumoGre(db, mod, metas);
  const complementares = !(mod === 'eja' || mod === 'alfabetiza');
  const info = INFO_FAIXA[g.faixa];
  const d = g.pct - g.meta;
  const fraseMeta = d < 0
    ? `Faltam ${fmtPontos(d)} para a meta de ${fmtPct(g.meta, 0)}.`
    : `Está ${fmtPontos(d)} acima da meta de ${fmtPct(g.meta, 0)}.`;
  const ordenados = [...g.resumos].sort((a, b) => b.pct - a.pct);
  const discRisco = somar(g.resumos, r => r.discRisco), discAten = somar(g.resumos, r => r.discAtencao);
  const escolasAgu = g.resumos.filter(r => r.agu > 0).length;
  const escolasEv = new Set(db.evasao.map(a => a.unidade).filter(Boolean)).size;

  if (!g.resumos.length) {
    el.innerHTML = `<div class="filtros"><div class="campo campo-seg">Modalidade ${seletorModalidade(mod)}</div></div>
      <div class="painel"><div class="vazio"><strong>Nenhuma turma nesta modalidade.</strong>Escolha outra modalidade ou envie as planilhas das escolas para public/dados.</div></div>`;
    return;
  }

  const kpis = [
    ['CH prevista', fmtNum(g.total), 'horas', `${fmtNum(somar(g.resumos, r => r.turmas.length))} turmas`],
    ['Aulas confirmadas', fmtNum(g.conf), '', `${fmtPct(g.pct)} do previsto`],
    ['Aguardando confirmação', fmtNum(g.agu), 'h', `em ${escolasAgu} ${escolasAgu === 1 ? 'escola' : 'escolas'}`],
    ['Disciplinas em risco', fmtNum(discRisco), '', `e ${fmtNum(discAten)} em atenção`]
  ];
  if (complementares) {
    kpis.push(['Docentes em risco', fmtNum(g.docentesRisco), '', g.docentesTotal ? `de ${fmtNum(g.docentesTotal)} docentes (${g.escolasComProf} ${g.escolasComProf === 1 ? 'escola' : 'escolas'})` : 'nenhum arquivo de professores']);
    kpis.push(['Alunos em risco de evasão', fmtNum(g.alunosRisco), '', `em ${escolasEv} ${escolasEv === 1 ? 'escola' : 'escolas'}`]);
  }

  const modoRanking = estado.rankingModo ||= armazenamento.ler('gre21.rankingModo', 'lista');
  const painelRanking = `<section class="painel" aria-labelledby="t-ranking">
        <div class="painel-cab"><div><h2 id="t-ranking">Ranking das escolas</h2><p class="sub">Percentual de aulas confirmadas sobre a carga horária prevista. ${modoRanking === 'cartoes' ? 'A marca no trilho indica a meta.' : 'A linha vertical marca a meta.'} Clique em uma escola para abrir os detalhes.</p></div>
          <div class="ferramentas">
            <div class="segmentado" role="group" aria-label="Forma de exibir o ranking">
              <button type="button" data-acao="ranking-modo" data-valor="lista" aria-pressed="${modoRanking === 'lista'}">Barras</button>
              <button type="button" data-acao="ranking-modo" data-valor="cartoes" aria-pressed="${modoRanking === 'cartoes'}">Cartões</button>
            </div>
            <button type="button" class="botao botao-pequeno" data-acao="ranking-pdf" title="Baixar o ranking em PDF, com os cartões e as barras">Baixar PDF</button>
          </div></div>
        <div class="painel-corpo">${modoRanking === 'cartoes'
          ? htmlCartoesRanking(ordenados, { selecionado: estado.escola, complementares })
          : htmlRanking(ordenados, { meta: g.meta, selecionado: estado.escola })}</div>
      </section>`;

  el.innerHTML = `
    <div class="filtros" role="search">
      <div class="campo campo-seg">Modalidade ${seletorModalidade(mod)}</div>
      <p class="fraco" style="font-size:14px;margin-left:auto;max-width:56ch">Clique em uma escola, em qualquer gráfico, para abrir os detalhes dela.</p>
    </div>

    <section class="destaque ${info.classe}" aria-labelledby="destaque-titulo">
      <div>
        <p class="destaque-num" id="destaque-titulo">${fmtPct(g.pct)}</p>
        <p class="destaque-frase">das aulas previstas foram confirmadas nas ${g.resumos.length} unidades da ${esc(db.gre)}${mod === 'todos' ? '' : ` (${rotuloModalidade(mod)})`}.</p>
        <div class="destaque-meta">${seloFaixa(g.faixa, null, true)}<span>${fraseMeta}</span></div>
      </div>
      <div class="destaque-regua">
        <h2>Onde está cada escola em relação à meta</h2>
        <div class="grafico" id="regua"></div>
        <div class="contagem-faixas">${FAIXAS.map(f => `<button type="button" class="${INFO_FAIXA[f].classe}" data-acao="filtrar-situacao" data-valor="${f}" title="Ver as escolas nesta situação">${iconeFaixa(f)}<b>${g.contagem[f]}</b> ${INFO_FAIXA[f].plural}</button>`).join('')}</div>
      </div>
    </section>

    <section class="kpis" aria-label="Indicadores da GRE">
      ${kpis.map(([r, v, u, s]) => `<div class="kpi"><p class="kpi-rot">${r}</p><p class="kpi-val">${v}${u ? `<span class="unid">${u}</span>` : ''}</p><p class="kpi-sub">${s}</p></div>`).join('')}
    </section>

    ${modoRanking === 'cartoes' ? `
    ${painelRanking}
    <div class="grade-2">
      ${htmlPainelMensal(db)}
      ${htmlOndeAgir(g, metas, mod)}
    </div>` : `
    <div class="grade-2">
      ${painelRanking}
      <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
        ${htmlPainelMensal(db)}
        ${htmlOndeAgir(g, metas, mod)}
      </div>
    </div>`}

    ${complementares ? htmlDocentesAlunos(db) : ''}
    ${db.avisos?.length ? `<details class="aviso-dados"><summary>${db.avisos.length} aviso(s) no processamento das planilhas</summary><ul>${db.avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul></details>` : ''}
  `;

  const regua = el.querySelector('#regua');
  const itens = g.resumos.map(r => ({
    id: r.u.id, nome: r.u.exibicao, pct: r.pct, faixa: r.faixa,
    linhas: [`${fmtNum(r.conf)} de ${fmtNum(r.total)} aulas`, r.agu ? `${fmtNum(r.agu)} h aguardando confirmação` : 'Nada aguardando confirmação']
  }));
  const animar = estado.primeiraRegua && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  estado.primeiraRegua = false;
  let primeira = true;
  aoRedimensionar(regua, () => {
    desenharRegua(regua, { itens, meta: g.meta, media: g.pct, rotuloMedia: db.gre, animar: animar && primeira });
    primeira = false;
  });

  const mensal = el.querySelector('#graficoMensal');
  if (mensal) desenharGraficoGres(mensal, db);
}

/* ------------------------------------------------------------------ 21ª GRE mês a mês */

function htmlPainelMensal(db) {
  if (!db.gres?.linhas?.length) return '';
  return `<section class="painel" aria-labelledby="t-mensal">
    <div class="painel-cab"><div><h2 id="t-mensal">${esc(db.gre)} mês a mês</h2>
      <p class="sub">Carga horária registrada sobre a esperada em cada mês, comparada com as demais GREs (planilha da SEDUC, todas as modalidades).</p></div>
      <button type="button" class="botao botao-pequeno botao-texto" data-acao="ir-aba" data-aba="evolucao">Ver evolução completa</button></div>
    <div class="painel-corpo">
      <div class="legenda" style="margin-bottom:6px">
        <span><i class="chave-linha" style="--cor:var(--azul)"></i>${esc(db.gre)}</span>
        <span><i class="chave-linha" style="--cor:var(--contexto-forte)"></i>Média das GREs</span>
        <span><i class="chave-linha" style="--cor:var(--contexto)"></i>Demais GREs</span>
      </div>
      <div class="grafico" id="graficoMensal"></div>
      ${db.gres.parcial ? `<p class="nota" style="margin-top:6px">${esc(mesLongo(db.gres.parcial))} ainda está em andamento e aparece como parcial.</p>` : ''}
    </div></section>`;
}

export function ehGreAlvo(db, nome) {
  const n = String(nome).replace(/\D/g, '');
  return n === String(db.gre).replace(/\D/g, '');
}

export function desenharGraficoGres(el, db, { altura = 250 } = {}) {
  const { meses, linhas, parcial } = db.gres;
  const iParcial = meses.indexOf(parcial);
  const alvo = linhas.find(l => ehGreAlvo(db, l.gre));
  const media = meses.map((m, i) => {
    const v = linhas.map(l => l.vals[i]).filter(x => x !== null && x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  });
  const series = [
    ...linhas.filter(l => l !== alvo).map(l => ({ nome: l.gre, vals: l.vals, tipo: 'contexto' })),
    { nome: 'Média das GREs', vals: media, tipo: 'media' },
    ...(alvo ? [{ nome: alvo.gre, vals: alvo.vals, tipo: 'destaque' }] : [])
  ];
  aoRedimensionar(el, () => desenharLinhas(el, {
    meses, series, parcial: iParcial, altura,
    dicaMes: i => {
      const ord = linhas.map(l => ({ gre: l.gre, v: l.vals[i] })).filter(o => o.v !== null && o.v !== undefined).sort((a, b) => b.v - a.v);
      const pos = alvo ? ord.findIndex(o => o.gre === alvo.gre) + 1 : 0;
      const v = alvo?.vals[i];
      return {
        v: v == null ? '–' : fmtPct(v),
        t: `${alvo ? alvo.gre : 'GRE'} em ${mesLongo(meses[i])}${i === iParcial ? ' (parcial)' : ''}`,
        l: [
          ...(pos ? [`${pos}º lugar entre ${ord.length} GREs`] : []),
          ['var(--contexto-forte)', `Média das GREs: ${fmtPct(media[i])}`],
          ...(ord[0] ? [`Maior: ${ord[0].gre} (${fmtPct(ord[0].v)})`] : [])
        ]
      };
    }
  }));
}

/* ------------------------------------------------------------------ onde agir primeiro */

function htmlOndeAgir(g, metas, mod) {
  const aguardando = [...g.resumos].filter(r => r.agu > 0).sort((a, b) => b.agu - a.agu).slice(0, 5);
  const turmas = g.resumos.flatMap(r => r.turmas.map(t => ({ t, r, meta: metaDe(t.mod, metas) })))
    .map(x => ({ ...x, dist: x.t.pct - x.meta }))
    .filter(x => x.dist < 0)
    .sort((a, b) => a.dist - b.dist).slice(0, 6);
  const listaAgu = aguardando.length ? `<ul class="acoes-lista">${aguardando.map(r => `<li>
      <button type="button" class="link-escola nome" data-acao="abrir-escola" data-id="${esc(r.u.id)}">${esc(r.u.exibicao)}</button>
      <span class="det">${r.turmas.filter(t => t.agu > 0).length} turma(s) com registros pendentes</span>
      <span class="val">${fmtNum(r.agu)} h<small>aguardando</small></span></li>`).join('')}</ul>` : '<p class="fraco">Nenhuma escola com aulas aguardando confirmação.</p>';
  const listaTurmas = turmas.length ? `<ul class="acoes-lista">${turmas.map(x => `<li>
      <button type="button" class="link-escola nome" data-acao="abrir-escola" data-id="${esc(x.r.u.id)}" title="${esc(x.t.nome)}">${esc(x.t.nome)}</button>
      <span class="det">${esc(x.r.u.exibicao)}</span>
      <span class="val">${iconeFaixa(faixa(x.t.pct, x.meta))} ${fmtPct(x.t.pct)}<small>meta ${fmtPct(x.meta, 0)}</small></span></li>`).join('')}</ul>` : '<p class="fraco">Todas as turmas estão na meta ou acima dela.</p>';
  return `<section class="painel" aria-labelledby="t-agir">
    <div class="painel-cab"><div><h2 id="t-agir">Onde agir primeiro</h2><p class="sub">Escolas com mais horas aguardando confirmação da coordenação e turmas mais distantes da meta.</p></div></div>
    <div class="painel-corpo grade-2" style="gap:24px">
      <div><h3 style="font-size:15px;margin-bottom:8px">Aguardando confirmação</h3>${listaAgu}</div>
      <div><h3 style="font-size:15px;margin-bottom:8px">Turmas mais abaixo da meta</h3>${listaTurmas}</div>
    </div></section>`;
}

/* ------------------------------------------------------------------ docentes e alunos */

function htmlDocentesAlunos(db) {
  const cp = { risco: 0, atencao: 0, conforme: 0, acima: 0 };
  for (const p of db.professores) cp[p.faixa]++;
  const ce = Object.fromEntries(CATEGORIAS_EVASAO.map(c => [c, 0]));
  for (const a of db.evasao) ce[a.categoria]++;
  const escolasProf = new Set(db.professores.map(p => p.unidade).filter(Boolean)).size;
  const docentes = db.professores.length
    ? htmlSegmentos(['risco', 'atencao', 'conforme', 'acima'].map(f => ({ rotulo: INFO_FAIXA_PROF[f].rotulo, valor: cp[f], classe: INFO_FAIXA[f].classe, icone: INFO_FAIXA[f].icone })), { rotuloTotal: `${db.professores.length} docentes` })
      + `<p class="nota" style="margin-top:8px">Arquivos de professores de ${escolasProf} de ${db.unidades.length} unidades. Faixas: risco abaixo de 70%, atenção de 70% a 89,9%, conforme de 90% a 100%.</p>`
    : '<p class="fraco">Nenhum arquivo de professores foi enviado para public/professores.</p>';
  const alunos = db.evasao.length
    ? htmlSegmentos(CATEGORIAS_EVASAO.map(c => ({ rotulo: INFO_EVASAO[c].rotulo, valor: ce[c], classe: INFO_EVASAO[c].classe, icone: INFO_EVASAO[c].icone })), { rotuloTotal: `${db.evasao.length} alunos` })
    : '<p class="fraco">Nenhum aluno em risco nos arquivos de public/evasao.</p>';
  return `<div class="grade-2">
    <section class="painel" aria-labelledby="t-doc"><div class="painel-cab"><div><h2 id="t-doc">Registros dos docentes</h2><p class="sub">Carga horária registrada por professor sobre a esperada.</p></div></div>
      <div class="painel-corpo">${docentes}</div></section>
    <section class="painel" aria-labelledby="t-alu"><div class="painel-cab"><div><h2 id="t-alu">Alunos em risco de evasão</h2><p class="sub">${fmtNum(db.evasao.length)} alunos identificados nos relatórios enviados.</p></div>
      <button type="button" class="botao botao-pequeno botao-texto" data-acao="ir-aba" data-aba="evasao">Ver alunos</button></div>
      <div class="painel-corpo">${alunos}</div></section>
  </div>`;
}

export const acoes = {
  'ranking-modo'(alvo, ctx) {
    ctx.estado.rankingModo = alvo.dataset.valor;
    armazenamento.gravar('gre21.rankingModo', alvo.dataset.valor);
    ctx.renderizar();
  },
  'ranking-pdf'(alvo, ctx) { gerarRelatorio(ctx, { tipo: 'ranking', formato: 'pdf' }, alvo); },
  'filtrar-situacao'(alvo, ctx) {
    ctx.estado.filtros.situacao = alvo.dataset.valor;
    ctx.irPara('escolas');
  }
};
