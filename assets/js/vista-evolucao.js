// Aba Evolução mensal: GREs mês a mês, escolas mês a mês e etapas.

import { esc, fmtPct, fmtNum, fmtPontos, mesLongo, mesCurto, dica } from './util.js';
import { pctSerie, rankingMensalGres } from './dados.js';
import { gerarRelatorio } from './relatorios.js';
import { criarCorrida, htmlCalor, htmlEscalaCalor } from './graficos.js';
import { desenharGraficoGres, ehGreAlvo } from './vista-painel.js';

let temporizador = null;

const INDICADORES = [
  { id: 'total', rotulo: 'Carga horária total', serie: s => s },
  { id: 'pt', rotulo: 'Português', serie: s => s?.pt },
  { id: 'mat', rotulo: 'Matemática', serie: s => s?.mat }
];

export function renderizar(el, ctx) {
  const { db, estado } = ctx;
  pararAnimacao();
  if (!db.gres?.linhas?.length) {
    el.innerHTML = `<div class="painel"><div class="vazio"><strong>Sem a planilha geral da SEDUC.</strong>Envie o arquivo de registros de aulas para public/gre para ver a evolução mês a mês.</div></div>`;
    return;
  }
  const { meses, linhas, parcial } = db.gres;
  const iParcial = meses.indexOf(parcial);
  const completos = meses.map((m, i) => i).filter(i => i !== iParcial);
  const ultimoCompleto = completos[completos.length - 1];
  const alvo = linhas.find(l => ehGreAlvo(db, l.gre));
  const media = l => { const v = completos.map(i => l.vals[i]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const anual = linhas.map(l => ({ gre: l.gre, media: media(l) })).sort((a, b) => (b.media ?? -1) - (a.media ?? -1));
  const posAnual = anual.findIndex(a => alvo && a.gre === alvo.gre) + 1;
  const posMes = i => { const ord = linhas.map(l => l.vals[i]).filter(v => v != null).sort((a, b) => b - a); return alvo?.vals[i] == null ? 0 : ord.indexOf(alvo.vals[i]) + 1; };
  if (estado.mesCorrida === undefined || estado.mesCorrida > meses.length) estado.mesCorrida = ultimoCompleto ?? meses.length - 1;
  // A última posição do controle mostra o ranking pela média do ano (meses completos).
  const linhasCorrida = linhas.map(l => ({ gre: l.gre, vals: [...l.vals, media(l)] }));
  const rotulos = [...meses.map((m, i) => mesCurto(m, true) + (i === iParcial ? '*' : '')), 'Média do ano'];
  const ind = INDICADORES.find(i => i.id === estado.indicadorMensal) || INDICADORES[0];
  const cartoesGres = rankingMensalGres(db);

  el.innerHTML = `
    <section class="kpis" aria-label="Indicadores da ${esc(db.gre)}">
      <div class="kpi"><p class="kpi-rot">${esc(db.gre)} em ${esc(mesLongo(meses[ultimoCompleto]))}</p><p class="kpi-val">${fmtPct(alvo?.vals[ultimoCompleto])}</p><p class="kpi-sub">último mês completo</p></div>
      <div class="kpi"><p class="kpi-rot">Posição em ${esc(mesCurto(meses[ultimoCompleto], true))}</p><p class="kpi-val">${posMes(ultimoCompleto) || '–'}º<span class="unid">de ${linhas.length}</span></p><p class="kpi-sub">entre as GREs do estado</p></div>
      <div class="kpi"><p class="kpi-rot">Média anual</p><p class="kpi-val">${fmtPct(alvo ? media(alvo) : null)}</p><p class="kpi-sub">meses completos (${mesCurto(meses[completos[0]])} a ${mesCurto(meses[ultimoCompleto])})</p></div>
      <div class="kpi"><p class="kpi-rot">Posição anual</p><p class="kpi-val">${posAnual || '–'}º<span class="unid">de ${linhas.length}</span></p><p class="kpi-sub">pela média anual</p></div>
      ${iParcial >= 0 ? `<div class="kpi"><p class="kpi-rot">${esc(mesLongo(parcial))}</p><p class="kpi-val">${fmtPct(alvo?.vals[iParcial])}</p><p class="kpi-sub">mês em andamento (parcial)</p></div>` : ''}
    </section>

    ${htmlRankingAnual(db, cartoesGres, iParcial >= 0 ? parcial : null)}
    ${htmlRankingMeses(db, cartoesGres)}

    <section class="painel" aria-labelledby="t-corrida">
      <div class="painel-cab"><div><h2 id="t-corrida">Ranking em movimento</h2>
        <p class="sub">Reproduza ou arraste o controle para ver as posições das GREs mudarem de um mês para o outro; a última posição mostra a média do ano.</p></div></div>
      <div class="painel-corpo">
        <div class="corrida-controles">
          <button type="button" class="botao botao-primario botao-pequeno" data-acao="reproduzir" id="btnReproduzir" aria-pressed="false">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>Reproduzir</span></button>
          <span class="corrida-mes" id="corridaMes" aria-live="polite"></span>
          <input type="range" id="corridaSlider" min="0" max="${meses.length}" step="1" value="${estado.mesCorrida}" aria-label="Mês exibido">
          <span class="selo" id="corridaPos" style="--st-fundo:var(--azul-claro)"></span>
        </div>
        <div class="corrida" id="corrida" role="img" aria-label="Ranking das GREs no mês escolhido"></div>
        <details class="tabela-alternativa"><summary>Ver todos os meses em tabela</summary>
          ${htmlCalor({ linhas: [...linhas].sort((a, b) => (media(b) ?? 0) - (media(a) ?? 0)).map(l => ({ id: l.gre, rotulo: l.gre, vals: l.vals, destaque: ehGreAlvo(db, l.gre) })), meses, parcial: iParcial, rotuloLinha: 'GRE' })}
        </details>
      </div>
    </section>

    <section class="painel" aria-labelledby="t-linhas">
      <div class="painel-cab"><div><h2 id="t-linhas">${esc(db.gre)} comparada às demais GREs</h2>
        <p class="sub">Passe o mouse sobre o gráfico (ou use as setas do teclado) para ver a posição em cada mês.</p></div>
        <div class="legenda"><span><i class="chave-linha" style="--cor:var(--azul)"></i>${esc(db.gre)}</span><span><i class="chave-linha" style="--cor:var(--contexto-forte)"></i>Média das GREs</span><span><i class="chave-linha" style="--cor:var(--contexto)"></i>Demais GREs</span></div></div>
      <div class="painel-corpo"><div class="grafico" id="graficoGres"></div></div>
    </section>

    ${db.mensal ? htmlEscolasMes(db, ind, estado) : ''}
    ${db.gres.etapas?.length ? htmlEtapas(db) : ''}
  `;

  const corrida = el.querySelector('#corrida');
  const irPara = criarCorrida(corrida, { linhas: linhasCorrida, ehAlvo: g => ehGreAlvo(db, g) });
  const slider = el.querySelector('#corridaSlider');
  const mostrar = i => {
    estado.mesCorrida = i;
    slider.value = i;
    const pos = irPara(i);
    el.querySelector('#corridaMes').textContent = rotulos[i];
    el.querySelector('#corridaPos').textContent = pos ? `${db.gre}: ${pos}º lugar${i === iParcial ? ' (mês parcial)' : i === meses.length ? ' na média do ano' : ''}` : '';
  };
  mostrar(estado.mesCorrida);
  slider.addEventListener('input', () => { pararAnimacao(); mostrar(Number(slider.value)); });
  el._mostrarMes = mostrar;
  el._totalMeses = meses.length + 1;

  desenharGraficoGres(el.querySelector('#graficoGres'), db, { altura: 300 });
  // Se a GRE destacada estiver fora da área visível do ranking anual, rola até ela,
  // deixando-a na borda direita para que as GREs à frente continuem à vista.
  const faixaAnual = el.querySelector('#anualRanking');
  const cartaoAlvo = faixaAnual?.querySelector('.alvo-gre');
  if (cartaoAlvo) {
    const excesso = cartaoAlvo.getBoundingClientRect().right - faixaAnual.getBoundingClientRect().right;
    if (excesso > 0) faixaAnual.scrollLeft += excesso + 12;
  }
  el.querySelector('#ordemMensal')?.addEventListener('change', e => { estado.ordemMensal = e.target.value; renderizar(el, ctx); });
}

const maiuscula = t => t.charAt(0).toUpperCase() + t.slice(1);

function botoesGres() {
  return `<div class="ferramentas">
    <button type="button" class="botao botao-pequeno" data-acao="gres-pdf" title="Ranking anual e ranking de cada mês em PDF">Baixar PDF</button>
    <button type="button" class="botao botao-pequeno" data-acao="gres-xlsx" title="Os mesmos rankings em planilha">Excel</button></div>`;
}

/** Linhas da dica: posição e distância para a GRE do painel. */
function linhasDica(db, l, alvo, onde) {
  const linhas = [`${l.pos}º lugar ${onde}`];
  if (!l.alvo && alvo?.v != null && l.v != null) {
    const d = alvo.v - l.v;
    linhas.push(Math.abs(d) < 0.05 ? `Empatada com a ${db.gre}` : `A ${db.gre} está ${fmtPontos(d)} ${d > 0 ? 'acima' : 'abaixo'}`);
  }
  return linhas;
}

/** Ranking anual: um cartão por GRE, lado a lado, na ordem da média do ano. */
function htmlRankingAnual(db, cartoes, mesParcial) {
  const anual = cartoes.find(c => c.media);
  if (!anual) return '';
  const alvo = anual.linhas.find(l => l.alvo);
  return `<section class="painel" aria-labelledby="t-anual">
    <div class="painel-cab"><div><h2 id="t-anual">Ranking anual das GREs</h2>
      <p class="sub">Média dos meses completos, da maior para a menor${mesParcial ? `; ${esc(mesLongo(mesParcial))} ainda está em andamento e não entra na média` : ''}.</p></div>
      ${botoesGres()}</div>
    <div class="painel-corpo"><div class="anual-ranking" id="anualRanking" role="list" aria-label="Ranking anual das GREs" tabindex="0">
      ${anual.linhas.map(l => `<div class="anual-card${l.alvo ? ' alvo-gre' : ''}" role="listitem" ${dica(l.gre, fmtPct(l.v), linhasDica(db, l, alvo, 'pela média do ano'))}>
        <span class="pos">${l.pos}º</span><span class="gre">${esc(l.gre)}</span><span class="val">${fmtPct(l.v)}</span>
        <span class="trilho" aria-hidden="true"><span style="width:${Math.min(100, l.v ?? 0).toFixed(1)}%"></span></span></div>`).join('')}
    </div></div></section>`;
}

/** Ranking por mês: um cartão por mês com todas as GREs, do maior para o menor percentual. */
function htmlRankingMeses(db, cartoes) {
  const meses = cartoes.filter(c => !c.media);
  if (!meses.length) return '';
  // Num mesmo ano letivo, o nome do mês basta no cartão; o ano vai no subtítulo.
  const anos = [...new Set(meses.map(c => c.mes.slice(3)))];
  const nomeMes = c => anos.length > 1 ? maiuscula(mesLongo(c.mes)) : maiuscula(mesLongo(c.mes).replace(/ de \d{4}$/, ''));
  return `<section class="painel" aria-labelledby="t-meses">
    <div class="painel-cab"><div><h2 id="t-meses">Ranking por mês</h2>
      <p class="sub">Todos os meses${anos.length === 1 ? ` de ${anos[0]}` : ''} lado a lado. Em cada cartão, as GREs aparecem do maior para o menor percentual, e a ${esc(db.gre)} fica destacada.</p></div>
      ${botoesGres()}</div>
    <div class="painel-corpo"><div class="meses-ranking">
      ${meses.map(c => {
        const alvo = c.linhas.find(l => l.alvo);
        const onde = `em ${mesLongo(c.mes)}${c.parcial ? ' (parcial)' : ''}`;
        return `<div class="mes-card${c.parcial ? ' parcial' : ''}">
        <h3 class="mes-titulo"${c.parcial ? ' title="Mês em andamento: dados parciais"' : ''}>${esc(nomeMes(c))}${c.parcial ? ' <span class="etiqueta">parcial</span>' : ''}</h3>
        <ol class="mes-lista" aria-label="Ranking ${esc(onde)}">${c.linhas.map(l => `<li${l.alvo ? ' class="alvo-gre"' : ''} ${dica(l.gre, l.v == null ? 'sem dado' : fmtPct(l.v), linhasDica(db, l, alvo, onde))}>
          <span class="pos">${l.pos}º</span><span class="gre">${esc(l.gre)}</span><span class="val">${l.v == null ? '–' : fmtPct(l.v)}</span>
          <span class="trilho" aria-hidden="true"><span style="width:${Math.min(100, l.v ?? 0).toFixed(1)}%"></span></span></li>`).join('')}</ol>
      </div>`;
      }).join('')}
    </div></div></section>`;
}

function htmlEscolasMes(db, ind, estado) {
  const meses = db.mensal.meses;
  const iParcial = meses.indexOf(db.gres?.parcial);
  const completos = meses.map((m, i) => i).filter(i => i !== iParcial);
  const ult = completos[completos.length - 1];
  let linhas = db.unidades.filter(u => u.serie).map(u => ({ id: u.id, rotulo: u.exibicao, vals: pctSerie(ind.serie(u.serie)), clicavel: true }));
  const media = v => { const x = completos.map(i => v[i]).filter(y => y != null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : -1; };
  const ordem = estado.ordemMensal || 'ultimo';
  if (ordem === 'nome') linhas.sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
  else if (ordem === 'media') linhas.sort((a, b) => media(b.vals) - media(a.vals));
  else linhas.sort((a, b) => (b.vals[ult] ?? -1) - (a.vals[ult] ?? -1));
  linhas.push({ id: 'gre', rotulo: `Total da ${db.gre}`, vals: pctSerie(ind.serie(db.mensal.gre)), total: true });
  return `<section class="painel" aria-labelledby="t-esc-mes">
    <div class="painel-cab"><div><h2 id="t-esc-mes">Escolas mês a mês</h2>
      <p class="sub">Carga horária registrada sobre a esperada em cada mês (planilha da SEDUC). Clique no nome para abrir a escola. A média considera só os meses completos.</p></div>
      <div class="ferramentas">
        <div class="segmentado" role="group" aria-label="Indicador">${INDICADORES.map(i => `<button type="button" data-acao="indicador" data-valor="${i.id}" aria-pressed="${i.id === ind.id}">${i.rotulo}</button>`).join('')}</div>
        <label class="campo" style="flex-direction:row;align-items:center;gap:8px">Ordenar
          <select class="entrada" data-acao-change="ordem-mensal" id="ordemMensal" style="min-height:34px;padding:4px 28px 4px 8px">
            <option value="ultimo" ${ordem === 'ultimo' ? 'selected' : ''}>Último mês completo</option>
            <option value="media" ${ordem === 'media' ? 'selected' : ''}>Média</option>
            <option value="nome" ${ordem === 'nome' ? 'selected' : ''}>Nome</option>
          </select></label>
      </div></div>
    <div class="painel-corpo">
      ${htmlCalor({ linhas, meses, parcial: iParcial })}
      <div style="margin-top:10px">${htmlEscalaCalor()}</div>
      ${iParcial >= 0 ? `<p class="nota" style="margin-top:6px">* ${esc(mesLongo(meses[iParcial]))} está em andamento: os valores ainda vão subir.</p>` : ''}
    </div></section>`;
}

function htmlEtapas(db) {
  const { meses, parcial, etapas } = db.gres;
  const iParcial = meses.indexOf(parcial);
  return `<section class="painel" aria-labelledby="t-etapas">
    <div class="painel-cab"><div><h2 id="t-etapas">Etapas da ${esc(db.gre)} mês a mês</h2>
      <p class="sub">Percentual por etapa do Censo, conforme a aba "Geral" da planilha da SEDUC. Etapas de EJA semestrais ficam vazias fora do seu período.</p></div></div>
    <div class="painel-corpo">${htmlCalor({ linhas: etapas.map(e => ({ id: e.etapa, rotulo: e.etapa, vals: e.vals })), meses, parcial: iParcial, rotuloLinha: 'Etapa' })}</div>
  </section>`;
}

function pararAnimacao() {
  if (temporizador) { clearInterval(temporizador); temporizador = null; }
  const b = document.getElementById('btnReproduzir');
  if (b) { b.setAttribute('aria-pressed', 'false'); b.querySelector('span').textContent = 'Reproduzir'; b.querySelector('svg').innerHTML = '<path d="M8 5v14l11-7z"/>'; }
}

export const acoes = {
  'gres-pdf'(alvo, ctx) { gerarRelatorio(ctx, { tipo: 'gres', formato: 'pdf' }, alvo); },
  'gres-xlsx'(alvo, ctx) { gerarRelatorio(ctx, { tipo: 'gres', formato: 'xlsx' }, alvo); },
  reproduzir(alvo, ctx) {
    const vista = document.getElementById('vista-evolucao');
    if (temporizador) { pararAnimacao(); return; }
    // Do fim (ou perto dele) a reprodução recomeça do primeiro mês.
    let i = ctx.estado.mesCorrida >= vista._totalMeses - 3 ? 0 : ctx.estado.mesCorrida;
    vista._mostrarMes(i);
    alvo.setAttribute('aria-pressed', 'true');
    alvo.querySelector('span').textContent = 'Pausar';
    alvo.querySelector('svg').innerHTML = '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>';
    temporizador = setInterval(() => {
      i++;
      if (i >= vista._totalMeses) { pararAnimacao(); return; }
      vista._mostrarMes(i);
    }, 1300);
  },
  indicador(alvo, ctx) { ctx.estado.indicadorMensal = alvo.dataset.valor; ctx.renderizar(); }
};
