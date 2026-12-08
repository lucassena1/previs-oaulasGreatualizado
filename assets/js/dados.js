// Carrega o dados.json gerado no build e prepara índices para o painel.

import { norm, titulo, agrupar, somar } from './util.js';
import { metricas, turmasDaModalidade, faixa, faixaProfessor, categoriaEvasao, metaDe } from './regras.js';

export async function carregarDados(forcar = false) {
  const url = 'dados.json' + (forcar ? `?t=${Date.now()}` : '');
  const resposta = await fetch(url, { cache: forcar ? 'no-store' : 'no-cache' });
  if (!resposta.ok) throw new Error(`não foi possível baixar dados.json (erro ${resposta.status})`);
  return preparar(await resposta.json());
}

export function preparar(b) {
  const mensal = b.mensal || null;
  const unidades = (b.unidades || []).map(u => ({
    ...u,
    exibicao: titulo(u.nome),
    turmas: u.turmas.map(t => ({ ...t, pct: t.total ? t.conf / t.total * 100 : 0 })),
    serie: mensal?.unidades?.[u.id] || null
  }));
  const porId = new Map(unidades.map(u => [u.id, u]));
  for (const u of unidades) u.sede = u.anexoDe ? porId.get(u.anexoDe) : null;

  const professores = (b.professores || []).map(p => ({ ...p, exibicao: titulo(p.nome), faixa: faixaProfessor(p.pct) }));
  const evasao = (b.evasao || []).map(a => ({ ...a, exibicao: titulo(a.aluno), escolaExibicao: titulo(porId.get(a.unidade)?.nome || a.escola), categoria: categoriaEvasao(a) }));

  const profPorUnidade = agrupar(professores, 'unidade');
  const evPorUnidade = agrupar(evasao, 'unidade');

  return {
    ...b,
    unidades, porId, professores, evasao, profPorUnidade, evPorUnidade, mensal,
    serieDaTurma(t) {
      if (!mensal?.turmas) return null;
      const series = t.ids.map(id => mensal.turmas[id]).filter(Boolean);
      if (!series.length) return null;
      const n = mensal.meses.length;
      const e = Array(n).fill(0), r = Array(n).fill(0);
      for (const s of series) for (let i = 0; i < n; i++) { e[i] += s.e[i] || 0; r[i] += s.r[i] || 0; }
      return { e, r };
    }
  };
}

/** Percentuais mês a mês de uma série {e, r} (null quando não havia carga prevista). */
export const pctSerie = s => s ? s.e.map((e, i) => e > 0 ? s.r[i] / e * 100 : null) : null;

/** Índices dos meses que entram em médias (exclui o mês parcial). */
export function mesesCompletos(db) {
  const meses = db.mensal?.meses || db.gres?.meses || [];
  return meses.map((m, i) => i).filter(i => meses[i] !== db.gres?.parcial);
}

/** Resumo de uma unidade para a modalidade escolhida. */
export function resumoUnidade(db, u, mod, metas) {
  const turmas = turmasDaModalidade(u, mod);
  const m = metricas(turmas);
  const meta = metaDe(mod, metas);
  const prof = db.profPorUnidade.get(u.id) || [];
  const ev = db.evPorUnidade.get(u.id) || [];
  const contaProf = { risco: 0, atencao: 0, conforme: 0, acima: 0 };
  for (const p of prof) contaProf[p.faixa]++;
  let discRisco = 0, discAtencao = 0;
  for (const t of turmas) {
    const mt = metaDe(t.mod, metas);
    for (const d of t.disc) {
      const f = faixa(d[1] ? d[2] / d[1] * 100 : 0, mt);
      if (f === 'risco') discRisco++; else if (f === 'atencao') discAtencao++;
    }
  }
  return {
    u, turmas, ...m, meta, faixa: faixa(m.pct, meta),
    professores: prof, contaProf, evasao: ev, discRisco, discAtencao,
    temModalidade: turmas.length > 0
  };
}

/** Resumo de toda a GRE (soma das unidades). */
export function resumoGre(db, mod, metas) {
  const resumos = db.unidades.map(u => resumoUnidade(db, u, mod, metas)).filter(r => r.temModalidade);
  const total = somar(resumos, r => r.total), conf = somar(resumos, r => r.conf), agu = somar(resumos, r => r.agu);
  const meta = metaDe(mod, metas);
  const pct = total ? conf / total * 100 : 0;
  const contagem = { risco: 0, atencao: 0, conforme: 0, acima: 0 };
  for (const r of resumos) contagem[r.faixa]++;
  return {
    resumos, total, conf, agu, pct, meta, faixa: faixa(pct, meta), contagem,
    docentesRisco: db.professores.filter(p => p.faixa === 'risco').length,
    docentesTotal: db.professores.length,
    alunosRisco: db.evasao.length,
    escolasComProf: new Set(db.professores.map(p => p.unidade).filter(Boolean)).size
  };
}

/**
 * Ranking das GREs em cada mês (um "cartão" por mês) e, por último, pela média
 * dos meses completos. Usado na tela e nos relatórios.
 */
export function rankingMensalGres(db) {
  if (!db.gres?.linhas?.length) return [];
  const { meses, linhas, parcial } = db.gres;
  const alvoDigitos = String(db.gre).replace(/\D/g, '');
  const ehAlvo = gre => String(gre).replace(/\D/g, '') === alvoDigitos;
  const ordenar = valores => valores
    .sort((a, b) => (b.v ?? -1) - (a.v ?? -1))
    .map((x, i) => ({ ...x, pos: i + 1, alvo: ehAlvo(x.gre) }));
  const cartoes = meses.map((mes, i) => ({
    mes, parcial: mes === parcial, media: false,
    linhas: ordenar(linhas.map(l => ({ gre: l.gre, v: l.vals[i] })))
  }));
  const completos = meses.map((m, i) => i).filter(i => meses[i] !== parcial);
  const mediaDe = vals => { const v = completos.map(i => vals[i]).filter(x => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  cartoes.push({ mes: null, parcial: false, media: true, linhas: ordenar(linhas.map(l => ({ gre: l.gre, v: mediaDe(l.vals) }))) });
  return cartoes;
}

export const ORDENS = [
  { id: 'maior', rotulo: 'Maior percentual' },
  { id: 'menor', rotulo: 'Menor percentual' },
  { id: 'aguardando', rotulo: 'Mais aguardando confirmação' },
  { id: 'disciplinas', rotulo: 'Mais disciplinas em risco' },
  { id: 'docentes', rotulo: 'Mais docentes em risco' },
  { id: 'evasao', rotulo: 'Mais alunos em risco' },
  { id: 'nome', rotulo: 'Nome da escola' }
];

/** Aplica os filtros da aba Escolas e devolve os resumos ordenados. */
export function filtrarEscolas(db, f, metas) {
  const q = norm(f.busca);
  const qTurma = norm(f.turma);
  const usaComplementares = !(f.modalidade === 'eja' || f.modalidade === 'alfabetiza');
  let lista = db.unidades.map(u => resumoUnidade(db, u, f.modalidade, metas)).filter(r => {
    if (!r.temModalidade) return false;
    if (q && !norm(r.u.nome).includes(q) && !String(r.u.inep).includes(f.busca.trim())) return false;
    if (qTurma && !r.turmas.some(t => norm(t.nome).includes(qTurma) || norm(t.etapa).includes(qTurma))) return false;
    if (f.pendencia === 'com' && !(r.agu > 0)) return false;
    if (f.pendencia === 'sem' && r.agu > 0) return false;
    if (f.situacao !== 'todas' && r.faixa !== f.situacao) return false;
    if (usaComplementares) {
      if (f.prof === 'risco' && !r.contaProf.risco) return false;
      if (f.prof === 'atencao' && !r.contaProf.atencao) return false;
      if (f.prof === 'conforme' && !r.contaProf.conforme) return false;
      if (f.prof === 'sem' && r.professores.length) return false;
      if (f.evasao === 'com' && !r.evasao.length) return false;
      if (f.evasao === 'sem' && r.evasao.length) return false;
    }
    return true;
  });
  const porPct = (a, b) => b.pct - a.pct;
  const ordens = {
    maior: porPct,
    menor: (a, b) => a.pct - b.pct,
    aguardando: (a, b) => b.agu - a.agu || porPct(a, b),
    disciplinas: (a, b) => b.discRisco - a.discRisco || a.pct - b.pct,
    docentes: (a, b) => b.contaProf.risco - a.contaProf.risco || porPct(a, b),
    evasao: (a, b) => b.evasao.length - a.evasao.length || porPct(a, b),
    nome: (a, b) => a.u.nome.localeCompare(b.u.nome, 'pt-BR')
  };
  lista.sort(ordens[f.ordem] || porPct);
  return lista;
}

/** Posição de cada unidade no ranking geral (maior percentual primeiro). */
export function posicoes(resumos) {
  const ord = [...resumos].sort((a, b) => b.pct - a.pct);
  return new Map(ord.map((r, i) => [r.u.id, i + 1]));
}
