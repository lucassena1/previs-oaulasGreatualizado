// Funções utilitárias compartilhadas pelo painel e pelos relatórios.

export const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const formatos = new Map();
function nf(min, max) {
  const k = min + ':' + max;
  if (!formatos.has(k)) formatos.set(k, new Intl.NumberFormat('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: max }));
  return formatos.get(k);
}

/** 12.345 */
export const fmtNum = (n, casas = 0) => (n === null || n === undefined || !Number.isFinite(Number(n))) ? '–' : nf(0, casas).format(Number(n));
/** 84,7% */
export const fmtPct = (n, casas = 1) => (n === null || n === undefined || !Number.isFinite(Number(n))) ? '–' : nf(casas, casas).format(Number(n)) + '%';
/** "8,3 pontos" */
export const fmtPontos = d => { const v = Math.abs(d); return `${nf(1, 1).format(v)} ${v === 1 ? 'ponto' : 'pontos'}`; };
export const fmtCompacto = n => Math.abs(n) >= 10000 ? nf(0, 1).format(n / 1000) + ' mil' : fmtNum(n);

export function fmtDataHora(data) {
  const d = data instanceof Date ? data : new Date(data);
  if (Number.isNaN(d.getTime())) return '–';
  const dia = d.toLocaleDateString('pt-BR');
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${dia} às ${hora}`;
}
export const fmtData = data => { const d = data instanceof Date ? data : new Date(data); return Number.isNaN(d.getTime()) ? '–' : d.toLocaleDateString('pt-BR'); };

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** "02/2026" -> "fev" ou "fev/2026" */
export function mesCurto(rot, comAno = false) {
  const m = /^(\d{2})\/(\d{4})$/.exec(rot || '');
  if (!m) return rot;
  return MESES[Number(m[1]) - 1] + (comAno ? '/' + m[2].slice(2) : '');
}
export function mesLongo(rot) {
  const m = /^(\d{2})\/(\d{4})$/.exec(rot || '');
  return m ? `${MESES_LONGOS[Number(m[1]) - 1]} de ${m[2]}` : rot;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapa texto vindo das planilhas antes de inserir em HTML. */
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'nas', 'nos', 'a', 'o', 'as', 'os', 'para', 'com', 'por', 'ao']);
const SIGLAS = new Set(['CETI', 'CEJA', 'GRE', 'EJA', 'EMI', 'EPT', 'EF', 'EM', 'AEE', 'INEP', 'RA', 'CH', 'PI', 'SEDUC', 'EMTI', 'FIC', 'EMS', 'EMC', 'QP', 'FIQ', 'TI', 'TV', 'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'LP', 'UE', 'CEEP', 'IFPI', 'UFPI', 'UESPI', 'SESC', 'SENAI']);
/** "CETI PROFESSOR FLORESTAN FERNANDES" -> "CETI Professor Florestan Fernandes" */
export function titulo(s) {
  const txt = String(s ?? '').trim().replace(/\s+/g, ' ');
  if (!txt) return '';
  return txt.split(' ').map((p, i) => {
    const up = p.toLocaleUpperCase('pt-BR');
    const limpo = up.replace(/[^\p{L}\d]/gu, '');
    if (SIGLAS.has(limpo) || /^\d/.test(p) || (/^[IVX]+$/.test(limpo) && limpo.length <= 4 && i > 0)) return up;
    const low = p.toLocaleLowerCase('pt-BR');
    if (i > 0 && MINUSCULAS.has(low)) return low;
    return low.replace(/(^|[-(/'])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('pt-BR'));
  }).join(' ');
}

/** Converte texto em nome de arquivo seguro: letras, números, espaço, ponto, hífen e sublinhado. */
export function nomeArquivo(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[ºª]/g, '').replace(/[^A-Za-z0-9 ._-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'relatorio';
}

export function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export const armazenamento = {
  ler(chave, padrao) {
    try { const v = localStorage.getItem(chave); return v === null ? padrao : JSON.parse(v); } catch { return padrao; }
  },
  gravar(chave, valor) {
    try { localStorage.setItem(chave, JSON.stringify(valor)); return true; } catch { return false; }
  }
};

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const somar = (lista, f) => lista.reduce((s, x) => s + (Number(f(x)) || 0), 0);
export const limitar = (v, a, b) => Math.max(a, Math.min(b, v));

export function agrupar(lista, chave) {
  const m = new Map();
  for (const x of lista) {
    const k = typeof chave === 'function' ? chave(x) : x[chave];
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

/** Atributo data-dica com conteúdo de tooltip seguro (o texto é escapado aqui). */
export function dica(titulo, valor, linhas = []) {
  return `data-dica="${esc(JSON.stringify({ t: titulo, v: valor, l: linhas }))}"`;
}

const contadorIds = { n: 0 };
export const novoId = prefixo => `${prefixo}-${++contadorIds.n}`;

export function toast(mensagem, tipo = 'info', duracao = 4200) {
  const caixa = document.getElementById('toasts');
  if (!caixa) return;
  const el = document.createElement('div');
  el.className = 'toast' + (tipo === 'erro' ? ' erro' : '');
  el.textContent = mensagem;
  caixa.appendChild(el);
  setTimeout(() => el.remove(), duracao);
}
