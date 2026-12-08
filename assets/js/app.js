// Ponto de entrada do painel: carrega os dados, controla abas, metas,
// tema e o endereço da página (para que um link abra a mesma visão).

import { armazenamento, fmtDataHora, fmtPct, toast, debounce, limitar, esc } from './util.js';
import { carregarDados } from './dados.js';
import { iniciarDicas, esconderDica, iconeFaixa } from './graficos.js';
import { FAIXAS, INFO_FAIXA, limitesFaixas } from './regras.js';
import { EQUIPE } from './config.js';
import * as painel from './vista-painel.js';
import * as escolas from './vista-escolas.js';
import * as evolucao from './vista-evolucao.js';
import * as evasao from './vista-evasao.js';
import * as relatorios from './vista-relatorios.js';

const VISTAS = { painel, escolas, evolucao, evasao, relatorios };
const ABAS = Object.keys(VISTAS);

const estado = {
  aba: 'painel',
  escola: null,
  modalidade: 'todos',
  filtros: { busca: '', turma: '', pendencia: 'todas', prof: 'todos', evasao: 'todos', situacao: 'todas', ordem: 'maior', mais: false },
  primeiraRegua: true
};

const ctx = {
  db: null,
  estado,
  metas: { regular: 93, eja: 85 },
  renderizar,
  abrirEscola(id, { rolar = true } = {}) {
    if (!ctx.db?.porId.has(id)) return;
    estado.escola = id;
    estado.turmaAberta = null;
    irPara('escolas', { push: true });
    if (rolar) requestAnimationFrame(() => document.getElementById('detalheEscola')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  },
  irPara,
  definirModalidade(mod) {
    estado.modalidade = mod;
    gravarEndereco(false);
    renderizar();
  }
};

/* ------------------------------------------------------------------ endereço */

function lerEndereco() {
  const h = location.hash.replace(/^#\/?/, '');
  const [aba, qs] = h.split('?');
  const p = new URLSearchParams(qs || '');
  if (ABAS.includes(aba)) estado.aba = aba;
  const esc = p.get('escola');
  if (esc) estado.escola = esc;
  const mod = p.get('mod');
  estado.modalidade = ['regular', 'eja', 'alfabetiza'].includes(mod) ? mod : 'todos';
}

function gravarEndereco(push) {
  const p = new URLSearchParams();
  if (estado.aba === 'escolas' && estado.escola) p.set('escola', estado.escola);
  if (estado.modalidade !== 'todos') p.set('mod', estado.modalidade);
  const q = p.toString();
  const novo = `#/${estado.aba}${q ? '?' + q : ''}`;
  if (location.hash !== novo) history[push ? 'pushState' : 'replaceState'](null, '', novo);
}

function irPara(aba, { push = true } = {}) {
  if (!ABAS.includes(aba)) return;
  const mudou = estado.aba !== aba;
  estado.aba = aba;
  gravarEndereco(push && mudou);
  renderizar();
  if (mudou) window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

/* ------------------------------------------------------------------ renderização */

function renderizar() {
  esconderDica();
  document.querySelectorAll('.aba').forEach(b => {
    const ativa = b.dataset.aba === estado.aba;
    b.setAttribute('aria-selected', String(ativa));
    b.tabIndex = ativa ? 0 : -1;
  });
  if (!ctx.db) return;
  for (const [nome, vista] of Object.entries(VISTAS)) {
    const el = document.getElementById('vista-' + nome);
    const ativa = nome === estado.aba;
    el.hidden = !ativa;
    if (ativa) {
      try { vista.renderizar(el, ctx); }
      catch (e) {
        console.error(e);
        el.innerHTML = `<div class="painel"><div class="vazio"><strong>Não foi possível montar esta seção.</strong>${esc(e.message)}</div></div>`;
      }
    }
  }
  atualizarContadores();
}

function atualizarContadores() {
  const aba = document.getElementById('aba-evasao');
  const n = ctx.db?.evasao.length || 0;
  aba.innerHTML = `Alunos em risco${n ? `<span class="contador" aria-label="${n} alunos">${n}</span>` : ''}`;
}

function atualizarCabecalho() {
  const db = ctx.db;
  const el = document.getElementById('atualizacao');
  if (!db) return;
  el.innerHTML = `Dados processados em<b>${fmtDataHora(db.geradoEm)}</b>`;
  const f = db.fontes || {};
  el.title = [
    `Escolas: ${f.escolas?.length || 0} planilha(s)`,
    `Professores: ${f.professores?.length || 0} arquivo(s)`,
    `Evasão: ${f.evasao?.length || 0} arquivo(s)`,
    `SEDUC: ${f.gre || 'sem planilha'}`
  ].join('\n');
}

/* ------------------------------------------------------------------ metas */

function carregarMetas() {
  const padrao = ctx.db?.metasPadrao || { regular: 93, eja: 85 };
  const salvas = armazenamento.ler('gre21.metas', null);
  ctx.metas = {
    regular: limitar(Number(salvas?.regular ?? padrao.regular) || padrao.regular, 0, 100),
    eja: limitar(Number(salvas?.eja ?? padrao.eja) || padrao.eja, 0, 100)
  };
  document.getElementById('metaRegular').value = ctx.metas.regular;
  document.getElementById('metaEja').value = ctx.metas.eja;
  mostrarMetas();
}

function mostrarMetas() {
  document.querySelectorAll('.resumo-metas').forEach(el => { el.textContent = `${fmtPct(ctx.metas.regular, 0)} e ${fmtPct(ctx.metas.eja, 0)}`; });
  document.querySelectorAll('[data-abre-metas]').forEach(b => { b.title = `Meta do ensino regular: ${ctx.metas.regular}%. Meta de EJA e Alfabetiza: ${ctx.metas.eja}%.`; });
  const lr = limitesFaixas(ctx.metas.regular), le = limitesFaixas(ctx.metas.eja);
  document.getElementById('legendaFaixas').innerHTML = `<table class="tabela" style="font-size:14px">
    <thead><tr><th>Situação</th><th class="num">Regular</th><th class="num">EJA e Alfabetiza</th></tr></thead>
    <tbody>${FAIXAS.map(f => `<tr class="${INFO_FAIXA[f].classe}"><td>${iconeFaixa(f)} ${INFO_FAIXA[f].rotulo}</td><td class="num">${lr[f]}</td><td class="num">${le[f]}</td></tr>`).join('')}</tbody></table>`;
}

const aplicarMetas = debounce(() => {
  const r = Number(document.getElementById('metaRegular').value);
  const e = Number(document.getElementById('metaEja').value);
  if (!Number.isFinite(r) || !Number.isFinite(e)) return;
  ctx.metas = { regular: limitar(r, 0, 100), eja: limitar(e, 0, 100) };
  armazenamento.gravar('gre21.metas', ctx.metas);
  mostrarMetas();
  renderizar();
}, 250);

function iniciarMetas() {
  const botoes = [...document.querySelectorAll('[data-abre-metas]')];
  const pop = document.getElementById('popMetas');
  let origem = botoes[0];
  const abrir = v => {
    pop.hidden = !v;
    botoes.forEach(b => b.setAttribute('aria-expanded', String(v)));
    if (v) {
      // No celular o botão fica no cabeçalho: leva a barra até o topo para o painel aparecer.
      if (origem.closest('.topo')) document.querySelector('.barra').scrollIntoView({ block: 'start' });
      document.getElementById('metaRegular').focus({ preventScroll: true });
    }
  };
  botoes.forEach(b => b.addEventListener('click', () => { origem = b; abrir(pop.hidden); }));
  const botao = { contains: n => botoes.some(b => b.contains(n)), focus: () => origem.focus() };
  document.getElementById('btnMetasFechar').addEventListener('click', () => { abrir(false); botao.focus(); });
  document.getElementById('btnMetasPadrao').addEventListener('click', () => {
    const p = ctx.db?.metasPadrao || { regular: 93, eja: 85 };
    document.getElementById('metaRegular').value = p.regular;
    document.getElementById('metaEja').value = p.eja;
    aplicarMetas();
  });
  ['metaRegular', 'metaEja'].forEach(id => document.getElementById(id).addEventListener('input', aplicarMetas));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) { abrir(false); botao.focus(); } });
  document.addEventListener('pointerdown', e => {
    if (!pop.hidden && !pop.contains(e.target) && !botao.contains(e.target)) abrir(false);
  });
}

/* ------------------------------------------------------------------ eventos gerais */

function iniciarEventos() {
  document.querySelector('.abas').addEventListener('click', e => {
    const b = e.target.closest('.aba');
    if (b) irPara(b.dataset.aba);
  });
  document.querySelector('.abas').addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = ABAS.indexOf(estado.aba) + (e.key === 'ArrowRight' ? 1 : -1);
    const nova = ABAS[(i + ABAS.length) % ABAS.length];
    irPara(nova);
    document.getElementById('aba-' + nova).focus();
  });

  // Ações declaradas com data-acao em qualquer parte da página.
  document.addEventListener('click', e => {
    const alvo = e.target instanceof Element ? e.target.closest('[data-acao]') : null;
    if (!alvo) return;
    const acao = alvo.dataset.acao;
    if (acao === 'abrir-escola') { e.preventDefault(); ctx.abrirEscola(alvo.dataset.id); return; }
    if (acao === 'ir-aba') { e.preventDefault(); irPara(alvo.dataset.aba); return; }
    if (acao === 'modalidade') { e.preventDefault(); ctx.definirModalidade(alvo.dataset.valor); return; }
    const vista = VISTAS[estado.aba];
    if (vista.acoes?.[acao]) { e.preventDefault(); vista.acoes[acao](alvo, ctx, e); }
  });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof Element && e.target.matches('svg [data-acao][tabindex]')) {
      e.preventDefault();
      e.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
  });

  window.addEventListener('popstate', () => { lerEndereco(); renderizar(); });

  document.getElementById('btnTema').addEventListener('click', () => {
    const escuro = document.documentElement.dataset.tema !== 'escuro';
    if (escuro) document.documentElement.dataset.tema = 'escuro'; else delete document.documentElement.dataset.tema;
    armazenamento.gravar('gre21.tema', escuro ? 'escuro' : 'claro');
    document.querySelector('meta[name="theme-color"]').content = escuro ? '#171c23' : '#ffffff';
  });

  document.getElementById('btnAtualizar').addEventListener('click', async e => {
    const b = e.currentTarget;
    b.disabled = true;
    document.body.classList.add('recarregando');
    try {
      ctx.db = await carregarDados(true);
      atualizarCabecalho();
      renderizar();
      toast('Dados atualizados.');
    } catch (erro) {
      toast(`Não foi possível atualizar: ${erro.message}. Os dados anteriores continuam na tela.`, 'erro', 7000);
    } finally {
      b.disabled = false;
      document.body.classList.remove('recarregando');
    }
  });
}

/* ------------------------------------------------------------------ início */

async function iniciar() {
  document.getElementById('equipe').innerHTML = EQUIPE.map(([cargo, nome]) => `<li>${esc(cargo)} <b>${esc(nome)}</b></li>`).join('');
  iniciarDicas();
  lerEndereco();
  iniciarEventos();
  iniciarMetas();
  renderizar();
  try {
    ctx.db = await carregarDados();
  } catch (erro) {
    document.getElementById('carregando').innerHTML = `<div class="vazio"><strong>Não foi possível carregar os dados.</strong>
      Verifique a conexão e recarregue a página. Detalhe: ${esc(erro.message)}</div>`;
    document.getElementById('atualizacao').textContent = 'Sem dados';
    return;
  }
  document.getElementById('carregando').remove();
  carregarMetas();
  atualizarCabecalho();
  if (estado.escola && !ctx.db.porId.has(estado.escola)) estado.escola = null;
  gravarEndereco(false);
  renderizar();
}

iniciar();
