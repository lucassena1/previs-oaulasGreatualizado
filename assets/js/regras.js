// Regras de situação usadas na tela e nos relatórios.
// Mantêm exatamente os critérios do painel anterior.

import { norm, fmtPct, somar } from './util.js';

export const FAIXAS = ['risco', 'atencao', 'conforme', 'acima'];

export const INFO_FAIXA = {
  risco: { rotulo: 'Risco', plural: 'em risco', icone: '▼', classe: 'st-risco', forma: 'triangulo-baixo' },
  atencao: { rotulo: 'Atenção', plural: 'em atenção', icone: '◆', classe: 'st-atencao', forma: 'losango' },
  conforme: { rotulo: 'Conforme', plural: 'conformes', icone: '●', classe: 'st-conforme', forma: 'circulo' },
  acima: { rotulo: 'Acima da meta', plural: 'acima da meta', icone: '▲', classe: 'st-acima', forma: 'triangulo-cima' }
};

/**
 * Situação de um percentual em relação à meta:
 *   risco: 3 pontos ou mais abaixo da meta
 *   atenção: menos de 3 pontos abaixo da meta
 *   conforme: da meta até menos de 3 pontos acima
 *   acima da meta: 3 pontos ou mais acima
 */
export function faixa(pct, meta) {
  const d = (Number(pct) || 0) - meta;
  if (d <= -3) return 'risco';
  if (d < 0) return 'atencao';
  if (d < 3) return 'conforme';
  return 'acima';
}

export function limitesFaixas(meta) {
  return {
    risco: `até ${fmtPct(meta - 3, 0)}`,
    atencao: `de ${fmtPct(meta - 3, 0)} a ${fmtPct(meta, 0)}`,
    conforme: `de ${fmtPct(meta, 0)} a ${fmtPct(meta + 3, 0)}`,
    acima: `${fmtPct(meta + 3, 0)} ou mais`
  };
}

/** Meta aplicada: EJA e Alfabetiza usam a meta da EJA; o restante usa a meta regular. */
export const metaDe = (mod, metas) => (mod === 'eja' || mod === 'alfabetiza') ? metas.eja : metas.regular;

export const MODALIDADES = [
  { id: 'todos', rotulo: 'Todas' },
  { id: 'regular', rotulo: 'Regular' },
  { id: 'eja', rotulo: 'EJA' },
  { id: 'alfabetiza', rotulo: 'Alfabetiza' }
];
export const rotuloModalidade = id => ({ todos: 'Todas as modalidades', regular: 'Ensino regular', eja: 'EJA', alfabetiza: 'Alfabetiza' }[id] || id);
export const rotuloModCurto = id => ({ regular: 'Regular', eja: 'EJA', alfabetiza: 'Alfabetiza' }[id] || id);

export function turmasDaModalidade(unidade, mod) {
  return mod === 'todos' ? unidade.turmas : unidade.turmas.filter(t => t.mod === mod);
}

/**
 * Quantas aulas ainda precisam ser confirmadas para chegar à meta:
 * o menor número x tal que (confirmadas + x) / prevista >= meta.
 */
export function faltamParaMeta(prevista, confirmadas, meta) {
  if (!prevista) return 0;
  return Math.max(0, Math.ceil(meta * prevista / 100 - confirmadas - 1e-9));
}

export function metricas(turmas) {
  const total = somar(turmas, t => t.total);
  const conf = somar(turmas, t => t.conf);
  const agu = somar(turmas, t => t.agu);
  return { total, conf, agu, pct: total ? conf / total * 100 : 0, nTurmas: turmas.length };
}

/* ------------------------------------------------------------ docentes */

export const INFO_FAIXA_PROF = {
  risco: { rotulo: 'Risco', limites: 'abaixo de 70%' },
  atencao: { rotulo: 'Atenção', limites: 'de 70% a 89,9%' },
  conforme: { rotulo: 'Conforme o esperado', limites: 'de 90% a 100%' },
  acima: { rotulo: 'Acima da carga prevista', limites: 'acima de 100%' }
};
export function faixaProfessor(p) {
  p = Number(p) || 0;
  if (p > 100) return 'acima';
  if (p >= 90) return 'conforme';
  if (p >= 70) return 'atencao';
  return 'risco';
}

/* ------------------------------------------------------------ evasão */

export const CATEGORIAS_EVASAO = ['altissimo', 'alto', 'indefinido', 'inativo'];
export const INFO_EVASAO = {
  altissimo: { rotulo: 'Risco altíssimo', curto: 'Altíssimo', icone: '▼', classe: 'ev-altissimo' },
  alto: { rotulo: 'Risco alto', curto: 'Alto', icone: '◆', classe: 'ev-alto' },
  indefinido: { rotulo: 'Risco sem nível informado', curto: 'Sem nível', icone: '?', classe: 'ev-indefinido' },
  inativo: { rotulo: 'Inativo', curto: 'Inativos', icone: '✕', classe: 'ev-inativo' }
};
export function categoriaEvasao(a) {
  const c = norm(a.classe), s = norm(a.situacao);
  if (c.includes('INATIV') || /DESISTENTE|EXCLUIDO|ABANDONO|TRANSFERIDO/.test(s)) return 'inativo';
  if (s.includes('ALTISSIMO')) return 'altissimo';
  if (s.includes('ALTO')) return 'alto';
  return 'indefinido';
}
