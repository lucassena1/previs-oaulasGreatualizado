// Aba Alunos em risco de evasão.

import { esc, fmtNum, fmtPct, norm, debounce, agrupar } from './util.js';
import { CATEGORIAS_EVASAO, INFO_EVASAO } from './regras.js';
import { htmlSegmentos, htmlBarrasEmpilhadas } from './graficos.js';
import { gerarRelatorio } from './relatorios.js';

let ctxAtual = null;

function filtrar(db, f) {
  const q = norm(f.busca);
  return db.evasao.filter(a => {
    if (f.escola && (a.unidade || 'sem:' + a.escola) !== f.escola) return false;
    if (f.categoria !== 'todas' && a.categoria !== f.categoria) return false;
    if (q && !norm([a.aluno, a.ra, a.etapa, a.escola, a.situacao].join(' ')).includes(q)) return false;
    return true;
  });
}

export function renderizar(el, ctx) {
  ctxAtual = ctx;
  const { db, estado } = ctx;
  const f = estado.ev ||= { busca: '', escola: '', categoria: 'todas', ordem: { col: 'categoria', dir: 1 } };
  if (!db.evasao.length) {
    el.innerHTML = `<div class="painel"><div class="vazio"><strong>Nenhum aluno em risco nos arquivos enviados.</strong>Coloque os CSVs de evasão (colunas GRE, MUNICÍPIO, ESCOLA, ETAPA, RA, ALUNO, CLASS., SIT.) em public/evasao.</div></div>`;
    return;
  }
  const escolas = [...agrupar(db.evasao, a => a.unidade || 'sem:' + a.escola)].map(([id, lista]) => ({ id, rotulo: lista[0].escolaExibicao, n: lista.length }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
  const cont = Object.fromEntries(CATEGORIAS_EVASAO.map(c => [c, db.evasao.filter(a => a.categoria === c).length]));

  el.innerHTML = `
    <div class="filtros" role="search" aria-label="Filtros de alunos">
      <label class="campo campo-largo">Buscar aluno, RA ou etapa
        <input class="entrada" id="evBusca" type="search" value="${esc(f.busca)}" autocomplete="off" placeholder="Digite parte do nome"></label>
      <label class="campo">Escola
        <select class="entrada" id="evEscola"><option value="">Todas as escolas</option>
          ${escolas.map(e => `<option value="${esc(e.id)}" ${f.escola === e.id ? 'selected' : ''}>${esc(e.rotulo)} (${e.n})</option>`).join('')}</select></label>
      <div class="campo campo-seg">Classificação
        <div class="segmentado" role="group" aria-label="Classificação">
          <button type="button" data-acao="ev-categoria" data-valor="todas" aria-pressed="${f.categoria === 'todas'}">Todas</button>
          ${CATEGORIAS_EVASAO.map(c => `<button type="button" data-acao="ev-categoria" data-valor="${c}" aria-pressed="${f.categoria === c}">${INFO_EVASAO[c].curto}</button>`).join('')}
        </div></div>
    </div>

    <section class="kpis" aria-label="Resumo dos alunos em risco">
      <div class="kpi"><p class="kpi-rot">Alunos identificados</p><p class="kpi-val">${fmtNum(db.evasao.length)}</p><p class="kpi-sub">em ${escolas.length} ${escolas.length === 1 ? 'escola' : 'escolas'}</p></div>
      ${CATEGORIAS_EVASAO.map(c => `<div class="kpi ${INFO_EVASAO[c].classe}"><p class="kpi-rot"><span class="icone-st" aria-hidden="true">${INFO_EVASAO[c].icone}</span> ${INFO_EVASAO[c].rotulo}</p><p class="kpi-val">${fmtNum(cont[c])}</p><p class="kpi-sub">${fmtPct(cont[c] / db.evasao.length * 100, 0)} do total</p></div>`).join('')}
    </section>

    <div class="grade-2">
      <section class="painel" aria-labelledby="t-ev-esc"><div class="painel-cab"><div><h2 id="t-ev-esc">Por escola</h2><p class="sub">Clique em uma escola para abrir os detalhes dela.</p></div></div>
        <div class="painel-corpo">
          <div class="legenda" style="margin-bottom:8px">${CATEGORIAS_EVASAO.map(c => `<span class="${INFO_EVASAO[c].classe}"><i class="chave-ret" style="--cor:var(--st-cor)"></i>${INFO_EVASAO[c].rotulo}</span>`).join('')}</div>
          ${htmlBarrasEmpilhadas(escolas.map(e => ({ id: e.id, rotulo: e.rotulo, partes: Object.fromEntries(CATEGORIAS_EVASAO.map(c => [c, db.evasao.filter(a => (a.unidade || 'sem:' + a.escola) === e.id && a.categoria === c).length])) })).sort((a, b) => Object.values(b.partes).reduce((s, x) => s + x, 0) - Object.values(a.partes).reduce((s, x) => s + x, 0)), CATEGORIAS_EVASAO, INFO_EVASAO, { acao: 'abrir-escola' })}
        </div></section>
      <section class="painel" aria-labelledby="t-ev-etapa"><div class="painel-cab"><div><h2 id="t-ev-etapa">Por etapa</h2><p class="sub">Distribuição dos alunos identificados pela etapa de ensino.</p></div></div>
        <div class="painel-corpo">${htmlPorEtapa(db)}
          <div style="margin-top:16px">${htmlSegmentos(CATEGORIAS_EVASAO.map(c => ({ rotulo: INFO_EVASAO[c].rotulo, valor: cont[c], classe: INFO_EVASAO[c].classe, icone: INFO_EVASAO[c].icone })), { rotuloTotal: `${db.evasao.length} alunos` })}</div>
        </div></section>
    </div>

    <section class="painel" aria-labelledby="t-ev-lista">
      <div class="painel-cab"><div><h2 id="t-ev-lista">Relação de alunos</h2><p class="sub" id="evContagem"></p></div>
        <div class="ferramentas">
          <button type="button" class="botao botao-pequeno" data-acao="ev-pdf">PDF desta lista</button>
          <button type="button" class="botao botao-pequeno" data-acao="ev-xlsx">Excel desta lista</button>
        </div></div>
      <div class="painel-corpo" id="evTabela"></div>
    </section>

    <section class="painel" aria-labelledby="t-ev-def"><div class="painel-cab"><h2 id="t-ev-def">Como ler as classificações</h2></div>
      <div class="painel-corpo"><dl style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px 28px;margin:0">
        <div><dt style="font-weight:700">Alunos críticos</dt><dd style="margin:2px 0 0;color:var(--tinta-2)">Estudantes identificados com risco de abandono escolar ou com registro de inatividade.</dd></div>
        <div><dt style="font-weight:700">Risco de abandono (altíssimo, alto ou sem nível)</dt><dd style="margin:2px 0 0;color:var(--tinta-2)">Alunos com notas baixas, baixa frequência ou poucos registros de notas e frequência no sistema.</dd></div>
        <div><dt style="font-weight:700">Inativos</dt><dd style="margin:2px 0 0;color:var(--tinta-2)">Matrícula já em situação de inatividade, por exclusão, desistência ou abandono.</dd></div>
      </dl></div></section>`;

  const atualizar = debounce(() => renderizarTabela(), 160);
  el.querySelector('#evBusca').addEventListener('input', e => { f.busca = e.target.value; atualizar(); });
  el.querySelector('#evEscola').addEventListener('change', e => { f.escola = e.target.value; renderizarTabela(); });
  renderizarTabela();
}

function htmlPorEtapa(db) {
  const grupos = [...agrupar(db.evasao, a => a.etapa || 'Sem etapa')].map(([etapa, l]) => ({ etapa, n: l.length })).sort((a, b) => b.n - a.n);
  const max = Math.max(...grupos.map(g => g.n));
  return `<div class="ranking">${grupos.map(g => `<div class="ranking-linha" style="grid-template-columns:minmax(120px,220px) minmax(0,1fr) 44px" ${''}>
    <span class="ranking-nome" title="${esc(g.etapa)}">${esc(g.etapa)}</span>
    <span class="ranking-trilho"><span class="barra" style="width:${(g.n / max * 100).toFixed(1)}%;background:var(--azul)"></span></span>
    <span class="ranking-val">${fmtNum(g.n)}</span></div>`).join('')}</div>`;
}

const COLS = [
  { id: 'aluno', rotulo: 'Aluno' }, { id: 'escola', rotulo: 'Escola' }, { id: 'etapa', rotulo: 'Etapa' },
  { id: 'ra', rotulo: 'RA' }, { id: 'categoria', rotulo: 'Classificação' }, { id: 'situacao', rotulo: 'Situação' }
];

export function listaFiltrada(ctx) {
  const f = ctx.estado.ev;
  const ord = f.ordem || { col: 'categoria', dir: 1 };
  const valor = (a, c) => c === 'categoria' ? CATEGORIAS_EVASAO.indexOf(a.categoria) : c === 'aluno' ? a.exibicao : c === 'escola' ? a.escolaExibicao : (a[c] || '');
  return filtrar(ctx.db, f).sort((a, b) => {
    const va = valor(a, ord.col), vb = valor(b, ord.col);
    const r = typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR');
    return r * ord.dir || a.exibicao.localeCompare(b.exibicao, 'pt-BR');
  });
}

function renderizarTabela() {
  const el = document.getElementById('evTabela');
  if (!el) return;
  const f = ctxAtual.estado.ev;
  const lista = listaFiltrada(ctxAtual);
  const ord = f.ordem;
  document.getElementById('evContagem').textContent = `${lista.length} de ${ctxAtual.db.evasao.length} alunos com os filtros atuais.`;
  el.innerHTML = lista.length ? `<div class="tabela-envolve"><table class="tabela"><caption class="vh">Alunos em risco de evasão</caption>
    <thead><tr>${COLS.map(c => `<th class="${c.id === 'ra' ? 'col-sec' : ''}" ${ord.col === c.id ? `aria-sort="${ord.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button type="button" data-acao="ev-ordenar" data-col="${c.id}">${c.rotulo}</button></th>`).join('')}</tr></thead>
    <tbody>${lista.map(a => { const i = INFO_EVASAO[a.categoria]; return `<tr>
      <td><b>${esc(a.exibicao)}</b></td>
      <td>${a.unidade ? `<button type="button" class="link-escola" data-acao="abrir-escola" data-id="${esc(a.unidade)}">${esc(a.escolaExibicao)}</button>` : esc(a.escolaExibicao)}</td>
      <td>${esc(a.etapa || '–')}</td><td class="num col-sec">${esc(a.ra || '–')}</td>
      <td><span class="selo ${i.classe}"><span class="icone-st" aria-hidden="true">${i.icone}</span>${i.rotulo}</span></td>
      <td>${esc(a.situacao || '–')}</td></tr>`; }).join('')}</tbody></table></div>`
    : `<div class="vazio"><strong>Nenhum aluno encontrado</strong>Ajuste a busca ou os filtros.</div>`;
}

export const acoes = {
  'ev-categoria'(alvo, ctx) { ctx.estado.ev.categoria = alvo.dataset.valor; ctx.renderizar(); },
  'ev-ordenar'(alvo, ctx) {
    const o = ctx.estado.ev.ordem;
    const col = alvo.dataset.col;
    ctx.estado.ev.ordem = o.col === col ? { col, dir: -o.dir } : { col, dir: 1 };
    renderizarTabela();
  },
  'ev-pdf'(alvo, ctx) { gerarRelatorio(ctx, { tipo: 'evasao', formato: 'pdf', filtroEvasao: { ...ctx.estado.ev } }, alvo); },
  'ev-xlsx'(alvo, ctx) { gerarRelatorio(ctx, { tipo: 'evasao', formato: 'xlsx', filtroEvasao: { ...ctx.estado.ev } }, alvo); }
};
