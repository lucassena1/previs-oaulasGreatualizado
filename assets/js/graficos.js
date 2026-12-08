// Gráficos em SVG/HTML feitos à mão (sem bibliotecas externas).
// Todos têm dica ao passar o mouse ou focar com o teclado, e os valores
// também aparecem em tabela, para que nada dependa só da cor.

import { esc, fmtPct, fmtNum, mesCurto, mesLongo, dica, limitar, debounce } from './util.js';
import { INFO_FAIXA } from './regras.js';

/* ------------------------------------------------------------------ dicas */

let elDica = null;

export function iniciarDicas() {
  elDica = document.getElementById('dica');
  const alvo = e => (e.target instanceof Element) ? e.target.closest('[data-dica]') : null;
  document.addEventListener('pointerover', e => {
    const a = alvo(e);
    if (a) mostrarDica(e.clientX, e.clientY, lerDica(a));
  });
  document.addEventListener('pointermove', e => {
    if (!elDica.hidden && alvo(e)) posicionar(e.clientX, e.clientY);
  });
  document.addEventListener('pointerout', e => {
    const a = alvo(e);
    if (a && !(e.relatedTarget instanceof Node && a.contains(e.relatedTarget))) esconderDica();
  });
  document.addEventListener('focusin', e => {
    const a = alvo(e);
    if (!a) return;
    const r = a.getBoundingClientRect();
    mostrarDica(r.left + r.width / 2, r.top, lerDica(a));
  });
  document.addEventListener('focusout', e => { if (alvo(e)) esconderDica(); });
  window.addEventListener('scroll', esconderDica, { passive: true });
}

function lerDica(el) {
  try { return JSON.parse(el.dataset.dica); } catch { return { t: el.dataset.dica }; }
}

export function mostrarDica(x, y, { t, v, l = [] }) {
  if (!elDica) return;
  elDica.replaceChildren();
  if (v) { const s = document.createElement('span'); s.className = 'dica-v'; s.textContent = v; elDica.append(s); }
  if (t) { const s = document.createElement('span'); s.className = 'dica-t'; s.textContent = t; elDica.append(s); }
  for (const linha of l) {
    const s = document.createElement('span');
    s.className = 'dica-l';
    if (Array.isArray(linha)) {
      const k = document.createElement('i');
      k.style.background = linha[0];
      s.append(k, document.createTextNode(linha[1]));
    } else s.textContent = linha;
    elDica.append(s);
  }
  elDica.hidden = false;
  posicionar(x, y);
}

function posicionar(x, y) {
  const w = elDica.offsetWidth, h = elDica.offsetHeight;
  let left = x + 14, top = y - h - 12;
  if (left + w > window.innerWidth - 8) left = Math.max(8, x - w - 14);
  if (top < 8) top = y + 20;
  elDica.style.left = left + 'px';
  elDica.style.top = top + 'px';
}

export function esconderDica() { if (elDica) elDica.hidden = true; }

/** Redesenha o gráfico quando a largura do contêiner muda. */
export function aoRedimensionar(el, desenhar) {
  let ultima = el.clientWidth;
  desenhar();
  if (typeof ResizeObserver === 'undefined') return;
  const ro = new ResizeObserver(debounce(() => {
    if (!el.isConnected) { ro.disconnect(); return; }
    if (Math.abs(el.clientWidth - ultima) > 4) { ultima = el.clientWidth; desenhar(); }
  }, 120));
  ro.observe(el);
}

/* ------------------------------------------------------------------ formas de situação */

export function formaSvg(forma, cx, cy, r) {
  const f = n => n.toFixed(1);
  switch (forma) {
    case 'triangulo-baixo': return `<path d="M${f(cx - r * 1.12)} ${f(cy - r * .82)}L${f(cx + r * 1.12)} ${f(cy - r * .82)}L${f(cx)} ${f(cy + r * 1.1)}Z"/>`;
    case 'triangulo-cima': return `<path d="M${f(cx - r * 1.12)} ${f(cy + r * .82)}L${f(cx + r * 1.12)} ${f(cy + r * .82)}L${f(cx)} ${f(cy - r * 1.1)}Z"/>`;
    case 'losango': return `<path d="M${f(cx)} ${f(cy - r * 1.22)}L${f(cx + r * 1.22)} ${f(cy)}L${f(cx)} ${f(cy + r * 1.22)}L${f(cx - r * 1.22)} ${f(cy)}Z"/>`;
    default: return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}"/>`;
  }
}

export const iconeFaixa = f => `<span class="icone-st" aria-hidden="true">${INFO_FAIXA[f].icone}</span>`;
export const seloFaixa = (f, texto, grande = false) =>
  `<span class="selo ${INFO_FAIXA[f].classe}${grande ? ' selo-grande' : ''}">${iconeFaixa(f)}${esc(texto ?? INFO_FAIXA[f].rotulo)}</span>`;

/* ------------------------------------------------------------------ régua de metas */

/**
 * Cada escola é um ponto numa escala de percentual. A faixa colorida sob o eixo
 * mostra onde começa cada situação; a linha marca a meta.
 */
export function desenharRegua(el, { itens, meta, media, rotuloMedia, animar = false }) {
  const W = Math.max(280, el.clientWidth || 600);
  const r = W < 520 ? 5.5 : 6.5;
  const me = 12, md = 12;
  const valores = itens.map(i => i.pct);
  let min = Math.min(meta - 12, ...valores, media ?? 100);
  min = Math.max(0, Math.floor(min / 10) * 10);
  let max = Math.max(100, ...valores);
  max = Math.ceil(max / 5) * 5;
  const x = v => me + (limitar(v, min, max) - min) / (max - min) * (W - me - md);

  const ordenados = [...itens].sort((a, b) => a.pct - b.pct);
  const fim = [];
  const passo = 2 * r + 4;
  const pontos = ordenados.map(it => {
    const px = x(it.pct);
    let linha = 0;
    while (fim[linha] !== undefined && px - fim[linha] < 2 * r + 4) linha++;
    fim[linha] = px;
    return { ...it, px, linha };
  });
  const topo = 46;
  const base = topo + Math.max(1, fim.length) * passo + 4;
  const H = base + 38;

  const partes = [];
  // faixas de situação sob o eixo
  const zonas = [['risco', min, meta - 3], ['atencao', meta - 3, meta], ['conforme', meta, meta + 3], ['acima', meta + 3, max]];
  for (const [f, a, b] of zonas) {
    const xa = x(Math.max(min, a)), xb = x(Math.min(max, b));
    if (xb - xa > 0.5) partes.push(`<rect class="${INFO_FAIXA[f].classe}" x="${xa.toFixed(1)}" y="${base + 3}" width="${(xb - xa - (f === 'acima' ? 0 : 2)).toFixed(1)}" height="5" rx="2" fill="var(--st-cor)" opacity=".85"/>`);
  }
  // marcas do eixo
  const intervalo = W < 520 ? 20 : 10;
  for (let v = Math.ceil(min / intervalo) * intervalo; v <= max; v += intervalo) {
    partes.push(`<text x="${x(v).toFixed(1)}" y="${base + 26}" text-anchor="middle">${v}%</text>`);
  }
  // meta e média da GRE
  const xm = x(meta);
  partes.push(`<line class="linha-meta" x1="${xm.toFixed(1)}" x2="${xm.toFixed(1)}" y1="${topo - 12}" y2="${base + 9}"/>`);
  const ancMeta = xm > W - 60 ? 'end' : xm < 60 ? 'start' : 'middle';
  partes.push(`<text class="rot-forte" x="${xm.toFixed(1)}" y="${topo - 18}" text-anchor="${ancMeta}">Meta ${fmtPct(meta, 0)}</text>`);
  if (media !== null && media !== undefined) {
    const xg = x(media);
    const perto = Math.abs(xg - xm) < 120;
    const yRot = perto ? topo - 34 : topo - 18;
    partes.push(`<line x1="${xg.toFixed(1)}" x2="${xg.toFixed(1)}" y1="${yRot + 5}" y2="${base + 9}" stroke="var(--azul)" stroke-width="2"/>`);
    const anc = xg > W - 90 ? 'end' : xg < 90 ? 'start' : 'middle';
    partes.push(`<text x="${xg.toFixed(1)}" y="${yRot}" text-anchor="${anc}" class="rot-valor" style="fill:var(--azul-texto)">${esc(rotuloMedia)} ${fmtPct(media)}</text>`);
  }
  // pontos
  for (const p of pontos) {
    const cy = base - r - 4 - p.linha * passo;
    const info = INFO_FAIXA[p.faixa];
    const deslocamento = animar ? (xm - p.px).toFixed(1) : 0;
    partes.push(`<g class="alvo regua-ponto ${info.classe}${animar ? ' entrando' : ''}" style="transform:translate(${deslocamento}px,0)" tabindex="0" role="button"
      aria-label="${esc(p.nome)}: ${fmtPct(p.pct)}, ${info.rotulo}" data-acao="abrir-escola" data-id="${esc(p.id)}"
      ${dica(p.nome, fmtPct(p.pct), [info.rotulo, ...(p.linhas || [])])}>
      <circle cx="${p.px.toFixed(1)}" cy="${cy.toFixed(1)}" r="13" fill="transparent"/>
      <g class="marca" fill="var(--st-cor)" stroke="var(--superficie)" stroke-width="2">${formaSvg(info.forma, p.px, cy, r)}</g>
    </g>`);
  }
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Distribuição das escolas pelo percentual de aulas confirmadas">${partes.join('')}</svg>`;
  if (animar) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.querySelectorAll('.regua-ponto.entrando').forEach((g, i) => {
        g.style.transitionDelay = `${Math.min(i * 18, 400)}ms`;
        g.classList.remove('entrando');
        g.style.transform = 'translate(0px,0)';
      });
    }));
  }
}

/* ------------------------------------------------------------------ ranking em barras */

export function htmlRanking(resumos, { meta, selecionado, escalaMax } = {}) {
  if (!resumos.length) return '<p class="vazio"><strong>Nenhuma escola</strong>Ajuste os filtros para ver o ranking.</p>';
  const maior = Math.max(...resumos.map(r => r.pct), 100);
  const esc100 = escalaMax || (maior > 100 ? Math.ceil(maior / 10) * 10 : 100);
  const p = v => (limitar(v, 0, esc100) / esc100 * 100).toFixed(2);
  const linhas = resumos.map((r, i) => {
    const info = INFO_FAIXA[r.faixa];
    const metaR = r.meta ?? meta;
    return `<button type="button" class="ranking-linha" data-acao="abrir-escola" data-id="${esc(r.u.id)}" ${r.u.id === selecionado ? 'aria-current="true"' : ''}
      ${dica(r.u.exibicao, fmtPct(r.pct), [info.rotulo + ` (meta ${fmtPct(metaR, 0)})`, `${fmtNum(r.conf)} de ${fmtNum(r.total)} aulas confirmadas`, r.agu ? `${fmtNum(r.agu)} aguardando confirmação` : 'Nada aguardando confirmação'])}>
      <span class="ranking-pos">${i + 1}</span>
      <span class="ranking-nome">${esc(r.u.exibicao)}</span>
      <span class="ranking-trilho ${info.classe}" aria-hidden="true"><span class="barra" style="width:${p(r.pct)}%"></span><span class="meta" style="left:${p(metaR)}%"></span></span>
      <span class="ranking-val">${iconeFaixa(r.faixa)}${fmtPct(r.pct)}</span>
    </button>`;
  }).join('');
  const marcas = [0, 25, 50, 75, 100].filter(v => v <= esc100).map(v => `<span class="${v % 50 ? 'marca-sec' : ''}" style="left:${p(v)}%">${v}%</span>`).join('');
  const metaUnica = meta !== undefined ? `<span class="meta-rot" style="left:${p(meta)}%; top:-1px">Meta ${fmtPct(meta, 0)}</span>` : '';
  return `<div class="ranking">${linhas}</div>
    <div class="ranking-escala" aria-hidden="true"><span></span><span></span><span class="marcas">${marcas}</span><span></span></div>
    ${metaUnica ? `<div class="ranking-escala" aria-hidden="true"><span></span><span></span><span class="marcas">${metaUnica}</span><span></span></div>` : ''}`;
}

/* ------------------------------------------------------------------ ranking em cartões */

/**
 * Ranking em cartões dispostos na horizontal (uma grade que ocupa a largura toda).
 * Cada cartão: posição, nome, percentual com o símbolo da situação, barra com a meta e pendências.
 */
export function htmlCartoesRanking(resumos, { selecionado, complementares = true } = {}) {
  if (!resumos.length) return '<p class="vazio"><strong>Nenhuma escola</strong>Ajuste os filtros para ver o ranking.</p>';
  return `<div class="cartoes-ranking" role="list">${resumos.map((r, i) => {
    const info = INFO_FAIXA[r.faixa];
    const extras = [];
    if (r.agu > 0) extras.push(`${fmtNum(r.agu)} h aguardando`);
    if (complementares && r.contaProf.risco) extras.push(`${r.contaProf.risco} docente${r.contaProf.risco > 1 ? 's' : ''} em risco`);
    if (complementares && r.evasao.length) extras.push(`${r.evasao.length} aluno${r.evasao.length > 1 ? 's' : ''} em risco`);
    return `<button type="button" role="listitem" class="cartao-escola ${info.classe}" data-acao="abrir-escola" data-id="${esc(r.u.id)}" ${r.u.id === selecionado ? 'aria-current="true"' : ''}
      ${dica(r.u.exibicao, fmtPct(r.pct), [`${info.rotulo} (meta ${fmtPct(r.meta, 0)})`, `${fmtNum(r.conf)} de ${fmtNum(r.total)} aulas confirmadas`])}>
      <span class="ce-pos">${i + 1}</span>
      <span class="ce-nome"><span>${esc(r.u.exibicao)}</span></span>
      <span class="ce-pct">${iconeFaixa(r.faixa)}${fmtPct(r.pct)}</span>
      <span class="medidor" aria-hidden="true"><span style="width:${Math.min(100, r.pct).toFixed(1)}%"></span><i style="left:${Math.min(100, r.meta)}%"></i></span>
      <span class="ce-extra">${extras.length ? extras.map(x => `<span>${x}</span>`).join('') : '<span>Sem pendências de confirmação</span>'}</span>
    </button>`;
  }).join('')}</div>`;
}

/* ------------------------------------------------------------------ linhas mês a mês */

/**
 * series: [{ nome, vals, tipo: 'destaque' | 'media' | 'contexto' }]
 * Uma série em destaque (azul), a média em cinza escuro e o restante em cinza claro.
 */
export function desenharLinhas(el, { meses, series, parcial = -1, altura = 260, dicaMes }) {
  const W = Math.max(300, el.clientWidth || 600);
  const m = { e: 40, d: W < 520 ? 16 : 92, t: 14, b: 30 };
  const H = altura;
  const todos = series.flatMap(s => s.vals).filter(v => v !== null && v !== undefined);
  const maxV = Math.max(100, ...todos);
  const yMax = Math.ceil(maxV / 20) * 20;
  const n = meses.length;
  const x = i => m.e + (n <= 1 ? 0 : i / (n - 1)) * (W - m.e - m.d);
  const y = v => m.t + (1 - limitar(v, 0, yMax) / yMax) * (H - m.t - m.b);
  const partes = [];

  if (parcial >= 0) {
    const xa = parcial > 0 ? (x(parcial - 1) + x(parcial)) / 2 : x(parcial) - 10;
    partes.push(`<rect class="parcial-fundo" x="${xa.toFixed(1)}" y="${m.t}" width="${(x(parcial) - xa + 10).toFixed(1)}" height="${H - m.t - m.b}"/>`);
    partes.push(`<text x="${x(parcial).toFixed(1)}" y="${m.t + 12}" text-anchor="end">parcial</text>`);
  }
  partes.push('<g class="grade">');
  for (let v = 0; v <= yMax; v += 20) partes.push(`<line x1="${m.e}" x2="${W - m.d}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`);
  partes.push('</g>');
  for (let v = 0; v <= yMax; v += 20) partes.push(`<text x="${m.e - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}%</text>`);
  const pulo = W < 520 ? 2 : 1;
  meses.forEach((mes, i) => { if (i % pulo === 0 || i === n - 1) partes.push(`<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${mesCurto(mes)}</text>`); });

  const caminho = vals => {
    let d = '', aberto = false;
    vals.forEach((v, i) => {
      if (v === null || v === undefined || i === parcial) { aberto = false; return; }
      d += `${aberto ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      aberto = true;
    });
    return d;
  };
  const ordem = { contexto: 0, media: 1, destaque: 2 };
  const ordenadas = [...series].sort((a, b) => ordem[a.tipo] - ordem[b.tipo]);
  for (const s of ordenadas) {
    const classe = s.tipo === 'destaque' ? 'serie-destaque' : s.tipo === 'media' ? 'serie-media' : 'serie-contexto';
    if (s.tipo === 'destaque') {
      const validos = s.vals.map((v, i) => [v, i]).filter(([v, i]) => v !== null && v !== undefined && i !== parcial);
      if (validos.length > 1) {
        const area = `M${x(validos[0][1]).toFixed(1)} ${y(0).toFixed(1)}` + validos.map(([v, i]) => `L${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('') + `L${x(validos[validos.length - 1][1]).toFixed(1)} ${y(0).toFixed(1)}Z`;
        partes.push(`<path class="area-destaque" d="${area}"/>`);
      }
    }
    partes.push(`<path class="${classe}" d="${caminho(s.vals)}"/>`);
    if (parcial >= 0 && s.tipo !== 'contexto') {
      const a = s.vals[parcial - 1], b = s.vals[parcial];
      if (a != null && b != null) partes.push(`<path class="${classe}" opacity=".35" d="M${x(parcial - 1).toFixed(1)} ${y(a).toFixed(1)}L${x(parcial).toFixed(1)} ${y(b).toFixed(1)}"/>`);
    }
    if (s.tipo === 'destaque') {
      s.vals.forEach((v, i) => {
        if (v === null || v === undefined) return;
        const vazio = i === parcial;
        partes.push(`<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4" fill="${vazio ? 'var(--superficie)' : 'var(--azul)'}" stroke="${vazio ? 'var(--azul)' : 'var(--superficie)'}" stroke-width="2"/>`);
      });
      // rótulo no último mês completo
      let ult = -1;
      s.vals.forEach((v, i) => { if (v !== null && v !== undefined && i !== parcial) ult = i; });
      if (ult >= 0 && W >= 520) {
        partes.push(`<text class="rot-valor" x="${(x(ult) + 10).toFixed(1)}" y="${(y(s.vals[ult]) - 6).toFixed(1)}" style="fill:var(--azul-texto)">${fmtPct(s.vals[ult])}</text>`);
        partes.push(`<text x="${(x(ult) + 10).toFixed(1)}" y="${(y(s.vals[ult]) + 10).toFixed(1)}">${esc(s.nome)}</text>`);
      }
    }
  }
  partes.push(`<line class="mira" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" visibility="hidden"/>`);
  partes.push(`<rect class="captura" x="${m.e - 12}" y="${m.t}" width="${W - m.e - m.d + 24}" height="${H - m.t - m.b}" fill="transparent" tabindex="0" aria-label="Valores mês a mês; use as setas para navegar"/>`);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Evolução mês a mês">${partes.join('')}</svg>`;

  const svg = el.querySelector('svg');
  const mira = svg.querySelector('.mira');
  const captura = svg.querySelector('.captura');
  let atual = -1;
  const marcar = (i, cx, cy) => {
    atual = i;
    mira.setAttribute('x1', x(i)); mira.setAttribute('x2', x(i)); mira.setAttribute('visibility', 'visible');
    if (dicaMes) mostrarDica(cx, cy, dicaMes(i));
  };
  captura.addEventListener('pointermove', e => {
    const caixa = svg.getBoundingClientRect();
    const px = (e.clientX - caixa.left) * (W / caixa.width);
    const i = limitar(Math.round((px - m.e) / ((W - m.e - m.d) / Math.max(1, n - 1))), 0, n - 1);
    marcar(i, e.clientX, e.clientY);
  });
  const sair = () => { mira.setAttribute('visibility', 'hidden'); esconderDica(); atual = -1; };
  captura.addEventListener('pointerleave', sair);
  captura.addEventListener('blur', sair);
  captura.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const i = limitar((atual < 0 ? n - 1 : atual) + (e.key === 'ArrowRight' ? 1 : -1), 0, n - 1);
    const caixa = svg.getBoundingClientRect();
    marcar(i, caixa.left + x(i) * caixa.width / W, caixa.top + 20);
  });
}

/** Mini gráfico de linha (sem eixos) para listas e tabelas. */
export function svgFaisca(vals, { largura = 76, altura = 24, parcial = -1 } = {}) {
  const pontos = (vals || []).map((v, i) => [v, i]).filter(([v, i]) => v !== null && v !== undefined && i !== parcial);
  if (pontos.length < 2) return '';
  const n = vals.length;
  const maxV = Math.max(100, ...pontos.map(p => p[0]));
  const x = i => 2 + i / Math.max(1, n - 1) * (largura - 6);
  const y = v => 3 + (1 - limitar(v, 0, maxV) / maxV) * (altura - 6);
  const d = pontos.map(([v, i], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const [uv, ui] = pontos[pontos.length - 1];
  return `<svg class="faisca" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}" aria-hidden="true">
    <line x1="2" x2="${largura - 4}" y1="${y(100).toFixed(1)}" y2="${y(100).toFixed(1)}" stroke="var(--grade)" stroke-width="1"/>
    <path d="${d}" fill="none" stroke="var(--contexto-forte)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x(ui).toFixed(1)}" cy="${y(uv).toFixed(1)}" r="2.6" fill="var(--azul)"/></svg>`;
}

/* ------------------------------------------------------------------ tabela de calor */

const LIMITES_CALOR = [40, 50, 60, 70, 80, 90, 100];
export function classeCalor(v) {
  if (v === null || v === undefined) return 'vazio-cel';
  let b = 0;
  while (b < LIMITES_CALOR.length && v >= LIMITES_CALOR[b]) b++;
  return 'b' + b;
}
export const ROTULOS_CALOR = ['abaixo de 40%', '40% a 49%', '50% a 59%', '60% a 69%', '70% a 79%', '80% a 89%', '90% a 99%', '100% ou mais'];

export function htmlEscalaCalor() {
  return `<div class="escala-calor" aria-label="Escala de cores">${ROTULOS_CALOR.map((r, i) => `<span style="display:inline-flex;align-items:center;gap:4px"><i class="calor-amostra b${i}"></i>${r}</span>`).join('')}</div>`;
}

/**
 * linhas: [{ id, rotulo, titulo, vals, total, clicavel }]
 */
export function htmlCalor({ linhas, meses, parcial = -1, colunaMedia = true, rotuloLinha = 'Escola', acao = 'abrir-escola' }) {
  const completos = meses.map((m, i) => i).filter(i => i !== parcial);
  const media = vals => {
    const v = completos.map(i => vals[i]).filter(x => x !== null && x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const cab = `<tr><th class="rotulo" scope="col">${esc(rotuloLinha)}</th>${meses.map((m, i) => `<th scope="col" class="${i === parcial ? 'parcial' : ''}" title="${esc(mesLongo(m))}${i === parcial ? ' (mês em andamento)' : ''}">${mesCurto(m)}${i === parcial ? '*' : ''}</th>`).join('')}${colunaMedia ? '<th scope="col" class="num" title="Média dos meses completos">Média</th>' : ''}</tr>`;
  const corpo = linhas.map(l => {
    const celulas = l.vals.map((v, i) => {
      const classe = classeCalor(v);
      const conteudo = v === null || v === undefined ? '–' : fmtNum(v, 0);
      return `<td class="cel ${classe}${i === parcial ? ' parcial' : ''}" ${v === null || v === undefined ? '' : dica(l.titulo || l.rotulo, fmtPct(v), [mesLongo(meses[i]) + (i === parcial ? ' (parcial)' : '')])}>${conteudo}</td>`;
    }).join('');
    const md = colunaMedia ? `<td class="media">${fmtPct(media(l.vals))}</td>` : '';
    const attrs = l.clicavel ? `class="clicavel" data-acao="${acao}" data-id="${esc(l.id)}"` : l.total ? 'class="total"' : l.destaque ? 'class="destaque"' : '';
    return `<tr ${attrs}><td class="rotulo" title="${esc(l.titulo || l.rotulo)}">${esc(l.rotulo)}</td>${celulas}${md}</tr>`;
  }).join('');
  return `<div class="calor-envolve"><table class="calor"><thead>${cab}</thead><tbody>${corpo}</tbody></table></div>`;
}

/* ------------------------------------------------------------------ corrida das GREs */

export function criarCorrida(el, { linhas, ehAlvo, altura = 28 }) {
  el.style.height = `${linhas.length * altura}px`;
  el.innerHTML = linhas.map((l, i) => `<div class="corrida-linha${ehAlvo(l.gre) ? ' alvo-gre' : ''}" data-i="${i}" style="transform:translateY(${i * altura}px)">
      <span class="pos num"></span><span class="gre">${esc(l.gre)}</span><span class="trilho"><span></span></span><span class="val"></span></div>`).join('');
  const elementos = [...el.children];
  return function irPara(indiceMes) {
    const ord = linhas.map((l, i) => ({ i, v: l.vals[indiceMes] })).sort((a, b) => (b.v ?? -1) - (a.v ?? -1));
    const maxV = Math.max(100, ...ord.map(o => o.v ?? 0));
    ord.forEach((o, pos) => {
      const e = elementos[o.i];
      e.style.transform = `translateY(${pos * altura}px)`;
      e.querySelector('.pos').textContent = `${pos + 1}º`;
      e.querySelector('.trilho span').style.width = `${o.v == null ? 0 : (o.v / maxV * 100).toFixed(2)}%`;
      e.querySelector('.val').textContent = o.v == null ? '–' : fmtPct(o.v);
    });
    return ord.findIndex(o => ehAlvo(linhas[o.i].gre)) + 1;
  };
}

/* ------------------------------------------------------------------ barras segmentadas */

/** partes: [{ rotulo, valor, classe, icone }] — uma barra fina e a legenda com os números. */
export function htmlSegmentos(partes, { legenda = true, rotuloTotal } = {}) {
  const total = partes.reduce((s, p) => s + p.valor, 0);
  if (!total) return '';
  const barra = `<div class="barra-seg" role="img" aria-label="${esc(partes.map(p => `${p.rotulo}: ${p.valor}`).join('; '))}">${partes.filter(p => p.valor > 0).map(p => `<span class="${p.classe}" style="flex:${p.valor}" ${dica(p.rotulo, `${fmtNum(p.valor)} (${fmtPct(p.valor / total * 100, 0)})`, rotuloTotal ? [rotuloTotal] : [])}></span>`).join('')}</div>`;
  const leg = legenda ? `<div class="legenda" style="margin-top:8px">${partes.map(p => `<span class="${p.classe}"><span class="icone-st" aria-hidden="true">${p.icone}</span>${esc(p.rotulo)} <b>${fmtNum(p.valor)}</b></span>`).join('')}</div>` : '';
  return barra + leg;
}

/** Barras horizontais empilhadas por categoria (ex.: alunos por escola). */
export function htmlBarrasEmpilhadas(linhas, categorias, info, { acao } = {}) {
  if (!linhas.length) return '';
  const max = Math.max(...linhas.map(l => categorias.reduce((s, c) => s + (l.partes[c] || 0), 0)));
  return `<div class="ranking">${linhas.map((l, i) => {
    const total = categorias.reduce((s, c) => s + (l.partes[c] || 0), 0);
    const segs = categorias.filter(c => l.partes[c]).map(c => `<span class="${info[c].classe}" style="flex:${l.partes[c]};background:var(--st-cor)" ${dica(l.rotulo, `${l.partes[c]} aluno(s)`, [info[c].rotulo])}></span>`).join('');
    const tag = acao ? 'button' : 'div';
    return `<${tag} ${acao ? `type="button" data-acao="${acao}" data-id="${esc(l.id)}"` : ''} class="ranking-linha">
      <span class="ranking-pos">${i + 1}</span><span class="ranking-nome" title="${esc(l.rotulo)}">${esc(l.rotulo)}</span>
      <span class="ranking-trilho"><span class="barra-seg" style="position:absolute;left:0;top:4px;height:12px;width:${(total / max * 100).toFixed(2)}%">${segs}</span></span>
      <span class="ranking-val">${fmtNum(total)}</span></${tag}>`;
  }).join('')}</div>`;
}
