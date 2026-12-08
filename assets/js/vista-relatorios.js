// Aba Relatórios: catálogo, opções e histórico (registro) dos relatórios emitidos.

import { esc, fmtDataHora, armazenamento, toast } from './util.js';
import { TIPOS, historico, gerarRelatorio, exportarHistorico, descreverEscopo } from './relatorios.js';
import { MODALIDADES, CATEGORIAS_EVASAO, INFO_EVASAO, rotuloModalidade } from './regras.js';

let ctxAtual = null;

export function renderizar(el, ctx) {
  ctxAtual = ctx;
  const { db, estado } = ctx;
  const r = estado.relatorio = {
    tipo: 'panorama', escola: estado.escola || '', modalidade: estado.modalidade, categoria: 'todas',
    somentePendentes: false, graficos: true, assinatura: true, observacoes: '',
    ...(estado.relatorio || {})
  };
  ctx.aoGerarRelatorio = () => renderizarHistorico();
  const def = TIPOS[r.tipo];
  const escolas = [...db.unidades].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const usaModalidade = ['panorama', 'ranking', 'escola', 'pendencias'].includes(r.tipo);
  const usaGraficos = ['panorama', 'escola'].includes(r.tipo);
  const temPdf = def.formatos.includes('pdf'), temXlsx = def.formatos.includes('xlsx');

  el.innerHTML = `
    <div class="relatorios-layout">
      <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
        <section class="painel" aria-labelledby="t-cat">
          <div class="painel-cab"><div><h2 id="t-cat">Escolha o relatório</h2>
            <p class="sub">Todos saem com número de emissão, data, metas usadas e, se quiser, observações e campos de assinatura.</p></div></div>
          <div class="painel-corpo"><div class="catalogo">
            ${Object.entries(TIPOS).map(([id, t]) => `<button type="button" class="cartao-rel" data-acao="rel-tipo" data-valor="${id}" aria-pressed="${id === r.tipo}">
              <h3>${esc(id === 'panorama' ? `Panorama da ${db.gre}` : t.titulo)}</h3><p>${esc(t.descricao)}</p>
              <span class="formatos">${t.formatos.map(f => `<span class="etiqueta">${f === 'pdf' ? 'PDF' : 'Excel'}</span>`).join('')}</span></button>`).join('')}
          </div></div>
        </section>
        <section class="painel historico" aria-labelledby="t-hist">
          <div class="painel-cab"><div><h2 id="t-hist">Histórico de relatórios</h2>
            <p class="sub">Registro dos relatórios emitidos neste navegador, com número, data, escopo e observações. Use "Gerar de novo" para emitir a mesma versão com os dados atuais.</p></div>
            <div class="ferramentas">
              <button type="button" class="botao botao-pequeno" data-acao="hist-exportar">Exportar histórico (Excel)</button>
              <button type="button" class="botao botao-pequeno botao-texto" data-acao="hist-limpar">Limpar histórico</button>
            </div></div>
          <div class="painel-corpo" id="historico"></div>
        </section>
      </div>

      <aside class="painel opcoes-rel" aria-labelledby="t-opc">
        <div class="painel-cab"><div><h2 id="t-opc">${esc(r.tipo === 'panorama' ? `Panorama da ${db.gre}` : def.titulo)}</h2><p class="sub">${esc(def.descricao)}</p></div></div>
        <div class="painel-corpo">
          ${def.escopo !== 'gre' ? `<label class="campo">Escola
            <select class="entrada" id="relEscola">
              ${def.escopo === 'escola-ou-todas' ? `<option value="">Todas as unidades</option>` : `<option value="" disabled ${r.escola ? '' : 'selected'}>Escolha uma escola</option>`}
              ${escolas.map(u => `<option value="${esc(u.id)}" ${u.id === r.escola ? 'selected' : ''}>${esc(u.exibicao)}</option>`).join('')}
            </select></label>` : ''}
          ${usaModalidade ? `<div class="campo campo-seg">Modalidade
            <div class="segmentado" role="group" aria-label="Modalidade do relatório">${MODALIDADES.map(m => `<button type="button" data-acao="rel-mod" data-valor="${m.id}" aria-pressed="${m.id === r.modalidade}">${m.rotulo}</button>`).join('')}</div></div>` : ''}
          ${r.tipo === 'evasao' ? `<label class="campo">Classificação
            <select class="entrada" id="relCategoria"><option value="todas">Todas</option>${CATEGORIAS_EVASAO.map(c => `<option value="${c}" ${r.categoria === c ? 'selected' : ''}>${INFO_EVASAO[c].rotulo}</option>`).join('')}</select></label>` : ''}
          ${r.tipo === 'docentes' ? `<label class="check"><input type="checkbox" id="relPendentes" ${r.somentePendentes ? 'checked' : ''}> Somente docentes em risco ou em atenção</label>` : ''}
          ${usaGraficos && temPdf ? `<label class="check"><input type="checkbox" id="relGraficos" ${r.graficos ? 'checked' : ''}> Incluir gráficos no PDF</label>` : ''}
          ${temPdf ? `<label class="check"><input type="checkbox" id="relAssinatura" ${r.assinatura ? 'checked' : ''}> Incluir campos de assinatura no PDF</label>` : ''}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <label class="campo">Responsável pela emissão<input class="entrada" id="relResponsavel" value="${esc(armazenamento.ler('gre21.responsavel', ''))}" placeholder="Seu nome" autocomplete="name"></label>
            <label class="campo">Cargo ou função<input class="entrada" id="relCargo" value="${esc(armazenamento.ler('gre21.cargo', ''))}" placeholder="Ex.: Coord. de Ensino"></label>
          </div>
          ${temPdf ? `<label class="campo">Observações e encaminhamentos
            <textarea class="entrada" id="relObs" placeholder="Ex.: Reunião com a gestão marcada para 10/12. Priorizar a confirmação das aulas de Língua Portuguesa da 1ª série.">${esc(r.observacoes)}</textarea></label>` : ''}
          <p class="resumo-rel" id="relResumo"></p>
          <div class="botoes-gerar">
            ${temPdf ? `<button type="button" class="botao botao-primario" data-acao="rel-gerar" data-formato="pdf">Gerar PDF</button>` : ''}
            ${temXlsx ? `<button type="button" class="botao ${temPdf ? '' : 'botao-primario'}" data-acao="rel-gerar" data-formato="xlsx">Gerar Excel</button>` : ''}
          </div>
        </div>
      </aside>
    </div>`;

  const ligar = (id, ev, fn) => el.querySelector(id)?.addEventListener(ev, fn);
  ligar('#relEscola', 'change', e => { r.escola = e.target.value; resumo(); });
  ligar('#relCategoria', 'change', e => { r.categoria = e.target.value; resumo(); });
  ligar('#relPendentes', 'change', e => { r.somentePendentes = e.target.checked; resumo(); });
  ligar('#relGraficos', 'change', e => { r.graficos = e.target.checked; });
  ligar('#relAssinatura', 'change', e => { r.assinatura = e.target.checked; });
  ligar('#relObs', 'input', e => { r.observacoes = e.target.value; });
  ligar('#relResponsavel', 'change', e => armazenamento.gravar('gre21.responsavel', e.target.value.trim()));
  ligar('#relCargo', 'change', e => armazenamento.gravar('gre21.cargo', e.target.value.trim()));
  resumo();
  renderizarHistorico();
}

function parametros() {
  const r = ctxAtual.estado.relatorio;
  const p = {
    tipo: r.tipo, modalidade: r.modalidade, graficos: r.graficos, assinatura: r.assinatura, observacoes: r.observacoes,
    responsavel: armazenamento.ler('gre21.responsavel', ''), cargo: armazenamento.ler('gre21.cargo', '')
  };
  const def = TIPOS[r.tipo];
  if (def.escopo !== 'gre') p.escola = r.escola || '';
  if (r.tipo === 'evasao' && r.categoria !== 'todas') p.filtroEvasao = { categoria: r.categoria, busca: '', escola: '' };
  if (r.tipo === 'docentes') p.somentePendentes = r.somentePendentes;
  return p;
}

function resumo() {
  const el = document.getElementById('relResumo');
  if (!el) return;
  const { db, metas } = ctxAtual;
  const p = parametros();
  const partes = [`<b>Escopo:</b> ${esc(descreverEscopo(db, p))}.`];
  if (['panorama', 'ranking', 'escola', 'pendencias'].includes(p.tipo)) partes.push(`<b>Metas:</b> regular ${metas.regular}%, EJA e Alfabetiza ${metas.eja}% (altere em "Metas", no alto da página).`);
  partes.push(`<b>Dados:</b> processados em ${fmtDataHora(db.geradoEm)}.`);
  el.innerHTML = partes.join(' ');
}

function renderizarHistorico() {
  const el = document.getElementById('historico');
  if (!el) return;
  const lista = historico.listar();
  if (!lista.length) {
    el.innerHTML = `<div class="vazio"><strong>Nenhum relatório emitido ainda neste navegador.</strong>Os relatórios gerados aqui ou nas outras abas aparecem nesta lista.</div>`;
    return;
  }
  el.innerHTML = `<div class="tabela-envolve"><table class="tabela"><caption class="vh">Histórico de relatórios</caption>
    <thead><tr><th>Número</th><th>Emitido em</th><th>Relatório</th><th>Escopo</th><th>Responsável</th><th><span class="vh">Ações</span></th></tr></thead>
    <tbody>${lista.slice(0, 100).map(h => `<tr>
      <td class="codigo">${esc(h.codigo)}</td>
      <td class="num" style="text-align:left">${esc(fmtDataHora(h.quando))}</td>
      <td><b>${esc(h.titulo)}</b> <span class="etiqueta">${h.formato === 'xlsx' ? 'Excel' : 'PDF'}</span></td>
      <td>${esc(h.escopo)}${h.observacoes ? `<div class="obs" title="${esc(h.observacoes)}">${esc(h.observacoes)}</div>` : ''}</td>
      <td>${esc(h.responsavel || '–')}</td>
      <td><div class="acoes">
        <button type="button" class="botao botao-pequeno" data-acao="hist-gerar" data-codigo="${esc(h.codigo)}" title="Emitir de novo com os dados atuais">Gerar de novo</button>
        <button type="button" class="botao botao-pequeno botao-texto" data-acao="hist-remover" data-codigo="${esc(h.codigo)}" aria-label="Remover ${esc(h.codigo)} do histórico">Remover</button>
      </div></td></tr>`).join('')}</tbody></table></div>
    ${lista.length > 100 ? `<p class="nota" style="margin-top:8px">Mostrando os 100 mais recentes de ${lista.length}. Exporte o histórico para ver todos.</p>` : ''}`;
}

export const acoes = {
  'rel-tipo'(alvo, ctx) { ctx.estado.relatorio.tipo = alvo.dataset.valor; ctx.renderizar(); },
  'rel-mod'(alvo, ctx) {
    ctx.estado.relatorio.modalidade = alvo.dataset.valor;
    alvo.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === alvo)));
    resumo();
  },
  'rel-gerar'(alvo, ctx) {
    const p = parametros();
    if (TIPOS[p.tipo].escopo === 'escola' && !p.escola) { toast('Escolha uma escola para este relatório.', 'erro'); document.getElementById('relEscola')?.focus(); return; }
    gerarRelatorio(ctx, { ...p, formato: alvo.dataset.formato }, alvo);
  },
  'hist-gerar'(alvo, ctx) {
    const h = historico.listar().find(x => x.codigo === alvo.dataset.codigo);
    if (h) gerarRelatorio(ctx, { ...h.params, formato: h.formato }, alvo);
  },
  'hist-remover'(alvo) { historico.remover(alvo.dataset.codigo); renderizarHistorico(); },
  'hist-limpar'() {
    if (!historico.listar().length) return;
    if (window.confirm('Apagar todo o histórico de relatórios deste navegador? Os arquivos já baixados não são afetados.')) { historico.limpar(); renderizarHistorico(); }
  },
  'hist-exportar'(alvo, ctx) {
    if (!historico.listar().length) { toast('O histórico está vazio.'); return; }
    exportarHistorico(ctx.db);
  }
};
