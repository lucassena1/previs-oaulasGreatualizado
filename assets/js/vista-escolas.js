// Aba Escolas: lista filtrável à esquerda e detalhes da escola escolhida à direita.

import { esc, fmtNum, fmtPct, fmtPontos, mesLongo, debounce, titulo, dica } from './util.js';
import { filtrarEscolas, resumoUnidade, pctSerie, ORDENS, posicoes } from './dados.js';
import { FAIXAS, INFO_FAIXA, INFO_FAIXA_PROF, INFO_EVASAO, CATEGORIAS_EVASAO, faixa, metaDe, rotuloModCurto, rotuloModalidade, faltamParaMeta } from './regras.js';
import { iconeFaixa, seloFaixa, svgFaisca, desenharLinhas, aoRedimensionar, htmlSegmentos } from './graficos.js';
import { seletorModalidade } from './vista-painel.js';
import { gerarRelatorio } from './relatorios.js';

let ctxAtual = null;

export function renderizar(el, ctx) {
  ctxAtual = ctx;
  const { estado } = ctx;
  const f = estado.filtros;
  const extrasAtivos = [f.turma, f.pendencia !== 'todas', f.prof !== 'todos', f.evasao !== 'todos'].filter(Boolean).length;
  el.innerHTML = `
    <div class="filtros" role="search" aria-label="Filtros das escolas">
      <label class="campo campo-largo">Buscar escola
        <input class="entrada" id="fBusca" type="search" placeholder="Nome ou INEP" value="${esc(f.busca)}" autocomplete="off"></label>
      <div class="campo campo-seg">Modalidade ${seletorModalidade(estado.modalidade)}</div>
      <label class="campo">Situação
        <select class="entrada" id="fSituacao">
          <option value="todas">Todas</option>
          ${FAIXAS.map(s => `<option value="${s}" ${f.situacao === s ? 'selected' : ''}>${INFO_FAIXA[s].rotulo}</option>`).join('')}
        </select></label>
      <label class="campo">Ordenar por
        <select class="entrada" id="fOrdem">${ORDENS.map(o => `<option value="${o.id}" ${f.ordem === o.id ? 'selected' : ''}>${o.rotulo}</option>`).join('')}</select></label>
      <button type="button" class="botao botao-pequeno mais" data-acao="mais-filtros" aria-expanded="${f.mais}" aria-controls="filtrosExtra">
        Mais filtros${extrasAtivos ? ` (${extrasAtivos})` : ''}</button>
      <div id="filtrosExtra" style="display:${f.mais ? 'flex' : 'none'};flex-wrap:wrap;gap:10px 12px;width:100%;align-items:flex-end">
        <label class="campo campo-largo">Turma, etapa ou módulo
          <input class="entrada" id="fTurma" type="search" placeholder="Ex.: Alfabetiza, Módulo I, 1ª Série" value="${esc(f.turma)}" autocomplete="off"></label>
        <label class="campo">Aguardando confirmação
          <select class="entrada" id="fPendencia">
            <option value="todas">Todas as escolas</option>
            <option value="com" ${f.pendencia === 'com' ? 'selected' : ''}>Com aulas aguardando</option>
            <option value="sem" ${f.pendencia === 'sem' ? 'selected' : ''}>Sem aulas aguardando</option>
          </select></label>
        <label class="campo">Docentes
          <select class="entrada" id="fProf">
            <option value="todos">Todas as escolas</option>
            <option value="risco" ${f.prof === 'risco' ? 'selected' : ''}>Com docente em risco</option>
            <option value="atencao" ${f.prof === 'atencao' ? 'selected' : ''}>Com docente em atenção</option>
            <option value="conforme" ${f.prof === 'conforme' ? 'selected' : ''}>Com docente conforme</option>
            <option value="sem" ${f.prof === 'sem' ? 'selected' : ''}>Sem arquivo de professores</option>
          </select></label>
        <label class="campo">Alunos em risco
          <select class="entrada" id="fEvasao">
            <option value="todos">Todas as escolas</option>
            <option value="com" ${f.evasao === 'com' ? 'selected' : ''}>Com alunos em risco</option>
            <option value="sem" ${f.evasao === 'sem' ? 'selected' : ''}>Sem alunos em risco</option>
          </select></label>
        <button type="button" class="botao botao-pequeno botao-texto" data-acao="limpar-filtros">Limpar filtros</button>
      </div>
    </div>
    <div class="escolas-layout">
      <aside class="painel lista-painel" aria-label="Escolas encontradas" id="listaEscolas"></aside>
      <div class="detalhe" id="detalheEscola" tabindex="-1"></div>
    </div>`;

  const atualizarTexto = debounce(() => { renderizarLista(); renderizarDetalhe(); }, 180);
  el.querySelector('#fBusca').addEventListener('input', e => { f.busca = e.target.value; atualizarTexto(); });
  el.querySelector('#fTurma').addEventListener('input', e => { f.turma = e.target.value; atualizarTexto(); });
  const selecao = (id, chave) => el.querySelector(id).addEventListener('change', e => { f[chave] = e.target.value; renderizar(el, ctx); });
  selecao('#fSituacao', 'situacao'); selecao('#fOrdem', 'ordem'); selecao('#fPendencia', 'pendencia'); selecao('#fProf', 'prof'); selecao('#fEvasao', 'evasao');

  renderizarLista();
  renderizarDetalhe();
}

/* ------------------------------------------------------------------ lista */

function renderizarLista() {
  const { db, estado, metas } = ctxAtual;
  const el = document.getElementById('listaEscolas');
  if (!el) return;
  const lista = filtrarEscolas(db, { ...estado.filtros, modalidade: estado.modalidade }, metas);
  ctxAtual.listaFiltrada = lista;
  if (lista.length && !lista.some(r => r.u.id === estado.escola)) {
    // mantém a escola aberta se ela existir; senão abre a primeira da lista
    if (!estado.escola || !db.porId.has(estado.escola)) estado.escola = lista[0].u.id;
  }
  const iParcial = db.mensal ? db.mensal.meses.indexOf(db.gres?.parcial) : -1;
  const total = db.unidades.length;
  el.innerHTML = `
    <div class="lista-cab">
      <div class="linha"><span class="total"><b>${lista.length}</b> de ${total} unidades</span>
        <span class="legenda" style="margin-left:auto;font-size:12.5px;gap:4px 10px">${FAIXAS.map(s => `<span class="${INFO_FAIXA[s].classe}" title="${INFO_FAIXA[s].rotulo}">${iconeFaixa(s)}${lista.filter(r => r.faixa === s).length}</span>`).join('')}</span></div>
    </div>
    <div class="lista-escolas">
      ${lista.length ? lista.map((r, i) => {
        const info = INFO_FAIXA[r.faixa];
        const marcas = [];
        if (r.agu > 0) marcas.push(`${fmtNum(r.agu)} h aguardando`);
        if (r.discRisco) marcas.push(`${r.discRisco} disc. em risco`);
        if (r.contaProf.risco) marcas.push(`${r.contaProf.risco} docente(s) em risco`);
        if (r.evasao.length) marcas.push(`${r.evasao.length} aluno(s) em risco`);
        const serie = pctSerie(r.u.serie);
        return `<button type="button" class="item-escola" data-acao="selecionar-escola" data-id="${esc(r.u.id)}" ${r.u.id === estado.escola ? 'aria-current="true"' : ''}>
          <span class="pos">${i + 1}</span>
          <span class="nome">${esc(r.u.exibicao)}</span>
          <span class="pct">${iconeFaixa(r.faixa)} ${fmtPct(r.pct)}</span>
          <span class="medidor ${info.classe}" aria-hidden="true"><span style="width:${Math.min(100, r.pct).toFixed(1)}%"></span><i style="left:${Math.min(100, r.meta)}%"></i></span>
          <span class="faisca" title="Mês a mês (SEDUC)">${svgFaisca(serie, { largura: 64, altura: 20, parcial: iParcial })}</span>
          ${marcas.length ? `<span class="marcas">${marcas.map(m => `<span>${m}</span>`).join('')}</span>` : ''}
        </button>`;
      }).join('') : `<div class="vazio"><strong>Nenhuma escola encontrada</strong>Ajuste a busca ou os filtros.</div>`}
    </div>`;
}

/* ------------------------------------------------------------------ detalhe */

function renderizarDetalhe() {
  const { db, estado, metas } = ctxAtual;
  const el = document.getElementById('detalheEscola');
  if (!el) return;
  const u = db.porId.get(estado.escola);
  if (!u) { el.innerHTML = `<div class="painel"><div class="vazio"><strong>Escolha uma escola na lista</strong>Os detalhes aparecem aqui.</div></div>`; return; }
  const mod = estado.modalidade;
  const r = resumoUnidade(db, u, mod, metas);
  const complementares = !(mod === 'eja' || mod === 'alfabetiza');
  const todos = db.unidades.map(x => resumoUnidade(db, x, mod, metas)).filter(x => x.temModalidade);
  const pos = posicoes(todos).get(u.id);
  const d = r.pct - r.meta;
  const info = INFO_FAIXA[r.faixa];
  const matriculas = u.serie?.matriculas;
  const turmasPend = r.turmas.filter(t => ['risco', 'atencao'].includes(faixa(t.pct, metaDe(t.mod, metas)))).length;

  if (!r.temModalidade) {
    el.innerHTML = `<div class="painel"><div class="vazio"><strong>${esc(u.exibicao)} não tem turmas de ${esc(rotuloModalidade(mod))}.</strong>Escolha outra modalidade para ver os dados desta unidade.</div></div>`;
    return;
  }

  const kpis = [
    ['CH prevista', fmtNum(r.total), 'h', `${r.turmas.length} turmas${matriculas ? `, ${fmtNum(matriculas)} matrículas` : ''}`],
    ['Aulas confirmadas', fmtNum(r.conf), '', `${fmtPct(r.pct)} do previsto`],
    ['Aguardando confirmação', fmtNum(r.agu), 'h', r.agu ? `em ${r.turmas.filter(t => t.agu > 0).length} turma(s)` : 'nenhuma pendência'],
    ['Turmas com pendência', fmtNum(turmasPend), '', `${r.discRisco} disciplina(s) em risco`]
  ];
  if (complementares) {
    kpis.push(['Docentes em risco', fmtNum(r.contaProf.risco), '', r.professores.length ? `de ${r.professores.length} docentes` : 'sem arquivo de professores']);
    kpis.push(['Alunos em risco', fmtNum(r.evasao.length), '', r.evasao.length ? `${r.evasao.filter(a => a.categoria === 'inativo').length} inativo(s)` : 'nenhum registro']);
  }

  el.innerHTML = `
    <section class="painel detalhe-cab ${info.classe}" aria-labelledby="t-escola">
      <div>
        <h2 id="t-escola">${esc(u.exibicao)}</h2>
        <div class="info">
          <span>INEP <b>${esc(u.inep || '–')}</b></span>
          ${u.municipio ? `<span>Município <b>${esc(titulo(u.municipio))}</b></span>` : ''}
          ${u.sede ? `<span>Anexo do <b>${esc(u.sede.exibicao)}</b></span>` : ''}
          <span>Posição <b>${pos}º de ${todos.length}</b></span>
          <span>Modalidade <b>${esc(rotuloModalidade(mod))}</b></span>
        </div>
      </div>
      <div class="acoes">
        <button type="button" class="botao botao-pequeno" data-acao="rel-escola" data-formato="pdf" title="Relatório completo da escola em PDF">PDF completo</button>
        <button type="button" class="botao botao-pequeno" data-acao="rel-pendencias" title="Somente disciplinas em risco ou atenção, docentes em risco e alunos em risco">PDF de pendências</button>
        <button type="button" class="botao botao-pequeno" data-acao="rel-escola" data-formato="xlsx" title="Planilha com turmas, disciplinas, docentes e alunos">Excel</button>
        <button type="button" class="botao botao-pequeno botao-texto" data-acao="rel-opcoes" title="Adicionar observações, assinatura e outras opções">Mais opções</button>
      </div>
      <div class="detalhe-progresso">
        ${seloFaixa(r.faixa, `${INFO_FAIXA[r.faixa].rotulo}: ${fmtPct(r.pct)}`, true)}
        <div>
          <div class="medidor medidor-grande ${info.classe}" role="img" aria-label="${fmtPct(r.pct)} de aulas confirmadas; meta ${fmtPct(r.meta, 0)}"><span style="width:${Math.min(100, r.pct).toFixed(1)}%"></span><i style="left:${Math.min(100, r.meta)}%"></i></div>
          <p class="fraco" style="font-size:13.5px;margin-top:6px">${d < 0 ? `Faltam ${fmtPontos(d)} para a meta de ${fmtPct(r.meta, 0)}.` : `${fmtPontos(d)} acima da meta de ${fmtPct(r.meta, 0)}.`}</p>
        </div>
      </div>
    </section>

    <section class="kpis" aria-label="Indicadores da escola">
      ${kpis.map(([rot, v, un, s]) => `<div class="kpi"><p class="kpi-rot">${rot}</p><p class="kpi-val">${v}${un ? `<span class="unid">${un}</span>` : ''}</p><p class="kpi-sub">${s}</p></div>`).join('')}
    </section>

    ${u.serie && db.mensal ? `<section class="painel" aria-labelledby="t-mes">
      <div class="painel-cab"><div><h2 id="t-mes">Mês a mês</h2><p class="sub">Carga horária registrada sobre a esperada em cada mês, segundo a planilha da SEDUC (todas as modalidades).</p></div>
        <div class="legenda"><span><i class="chave-linha" style="--cor:var(--azul)"></i>Esta escola</span><span><i class="chave-linha" style="--cor:var(--contexto-forte)"></i>${esc(db.gre)}</span></div></div>
      <div class="painel-corpo"><div class="grafico" id="graficoEscola"></div></div></section>` : ''}

    ${htmlTurmas(r, metas)}
    ${complementares ? htmlDocentes(r) : ''}
    ${complementares ? htmlAlunos(r) : ''}
  `;

  if (u.serie && db.mensal) {
    const g = el.querySelector('#graficoEscola');
    const meses = db.mensal.meses;
    const iParcial = meses.indexOf(db.gres?.parcial);
    const pe = pctSerie(u.serie), pg = pctSerie(db.mensal.gre);
    aoRedimensionar(g, () => desenharLinhas(g, {
      meses, parcial: iParcial, altura: 220,
      series: [{ nome: db.gre, vals: pg, tipo: 'media' }, { nome: 'Esta escola', vals: pe, tipo: 'destaque' }],
      dicaMes: i => ({
        v: pe[i] == null ? '–' : fmtPct(pe[i]),
        t: `${u.exibicao} em ${mesLongo(meses[i])}${i === iParcial ? ' (parcial)' : ''}`,
        l: [`${fmtNum(u.serie.r[i])} de ${fmtNum(u.serie.e[i])} h registradas`, ['var(--contexto-forte)', `${db.gre}: ${fmtPct(pg[i])}`]]
      })
    }));
  }
}

/* ------------------------------------------------------------------ turmas */

const COLS_TURMA = [
  { id: 'nome', rotulo: 'Turma' },
  { id: 'total', rotulo: 'CH prevista', num: true },
  { id: 'conf', rotulo: 'Confirmadas', num: true },
  { id: 'agu', rotulo: 'Aguardando', num: true },
  { id: 'pct', rotulo: 'Situação' }
];

function htmlTurmas(r, metas) {
  const { db, estado } = ctxAtual;
  const ord = estado.ordemTurmas || { col: 'pct', dir: 1 };
  const somentePend = estado.somentePendencias;
  const f = estado.filtros;
  const qTurma = f.turma ? f.turma.toLocaleLowerCase('pt-BR') : '';
  let turmas = r.turmas.map(t => ({ ...t, meta: metaDe(t.mod, metas) })).map(t => ({ ...t, faixa: faixa(t.pct, t.meta) }));
  if (qTurma) turmas = turmas.filter(t => (t.nome + ' ' + (t.etapa || '')).toLocaleLowerCase('pt-BR').includes(qTurma));
  if (somentePend) turmas = turmas.filter(t => t.faixa === 'risco' || t.faixa === 'atencao');
  turmas.sort((a, b) => {
    const va = a[ord.col], vb = b[ord.col];
    return (typeof va === 'string' ? va.localeCompare(vb, 'pt-BR') : va - vb) * ord.dir;
  });
  const iParcial = db.mensal ? db.mensal.meses.indexOf(db.gres?.parcial) : -1;
  const contagem = { risco: 0, atencao: 0, conforme: 0, acima: 0 };
  for (const t of r.turmas) contagem[faixa(t.pct, metaDe(t.mod, metas))]++;

  const linhas = turmas.map(t => {
    const aberta = estado.turmaAberta === t.nome;
    const serie = pctSerie(db.serieDaTurma(t));
    const info = INFO_FAIXA[t.faixa];
    let html = `<tr class="expansivel${aberta ? ' aberta' : ''}" data-acao="abrir-turma" data-turma="${esc(t.nome)}" tabindex="0" aria-expanded="${aberta}">
      <td><div style="display:flex;gap:6px;align-items:flex-start"><span class="seta" aria-hidden="true">▸</span><div>
        <div class="turma-nome">${esc(t.nome)}</div>
        <div class="turma-sub">${t.etapa ? esc(t.etapa) + ' ' : ''}<span class="etiqueta">${rotuloModCurto(t.mod)}</span> ${t.disc.length} disciplinas</div></div></div></td>
      <td class="num col-sec">${fmtNum(t.total)}</td><td class="num col-sec">${fmtNum(t.conf)}</td><td class="num col-sec">${t.agu ? fmtNum(t.agu) : '–'}</td>
      <td class="celula-pct ${info.classe}"><div class="conteudo-pct">
        <div class="medidor" ${dica(t.nome, fmtPct(t.pct), [info.rotulo + ` (meta ${fmtPct(t.meta, 0)})`])}><span style="width:${Math.min(100, t.pct).toFixed(1)}%"></span><i style="left:${Math.min(100, t.meta)}%"></i></div>
        <span class="valor">${iconeFaixa(t.faixa)} ${fmtPct(t.pct)}</span></div></td>
      <td class="faisca-cel">${svgFaisca(serie, { parcial: iParcial })}</td>
    </tr>`;
    if (aberta) {
      const disc = t.disc.map(([nome, ch, conf, agu]) => ({ nome, ch, conf, agu, pct: ch ? conf / ch * 100 : 0 }))
        .map(x => ({ ...x, faixa: faixa(x.pct, t.meta), faltam: faltamParaMeta(x.ch, x.conf, t.meta) }))
        .sort((a, b) => a.pct - b.pct);
      html += `<tr><td colspan="6" class="sub-tabela"><div class="tabela-envolve"><table class="tabela">
        <caption class="vh">Disciplinas da turma ${esc(t.nome)}</caption>
        <thead><tr><th>Disciplina</th><th class="num col-sec">CH prevista</th><th class="num col-sec">Confirmadas</th><th class="num col-sec">Aguardando</th><th class="num" title="Aulas que ainda precisam ser confirmadas para a disciplina atingir a meta da turma">Faltam p/ meta</th><th class="num">%</th><th>Situação</th></tr></thead>
        <tbody>${disc.map(x => `<tr><td>${esc(titulo(x.nome))}</td><td class="num col-sec">${fmtNum(x.ch)}</td><td class="num col-sec">${fmtNum(x.conf, 1)}</td><td class="num col-sec">${x.agu ? fmtNum(x.agu, 1) : '–'}</td><td class="num">${x.faltam ? `<b>${fmtNum(x.faltam)}</b>` : '–'}</td><td class="num"><b>${fmtPct(x.pct)}</b></td><td>${seloFaixa(x.faixa)}</td></tr>`).join('')}</tbody>
      </table></div></td></tr>`;
    }
    return html;
  }).join('');

  const cab = COLS_TURMA.map(c => {
    const ativo = ord.col === c.id;
    return `<th class="${c.num ? 'num col-sec' : ''}" ${ativo ? `aria-sort="${ord.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button type="button" data-acao="ordenar-turmas" data-col="${c.id}">${c.rotulo}</button></th>`;
  }).join('') + '<th class="col-faisca" title="Carga horária registrada sobre a esperada, mês a mês (SEDUC)">Mês a mês</th>';

  const excl = r.u.excluidas.filter(t => estado.modalidade === 'todos' || t.mod === estado.modalidade);
  const nConc = excl.filter(t => t.motivo === 'concluida').length, nSem = excl.filter(t => t.motivo === 'sem-registro').length;
  const notaExcl = excl.length ? `<details class="nota" style="margin-top:12px"><summary>${excl.length} turma(s) não entram no cálculo</summary>
      <p style="margin-top:6px">${nConc ? `${nConc} turma(s) de EJA ou Alfabetiza já concluídas (99,5% ou mais). ` : ''}${nSem ? `${nSem} turma(s) sem nenhuma aula confirmada ou aguardando.` : ''}</p>
      <ul>${excl.map(t => `<li>${esc(t.nome)} <span class="fraco">(${t.motivo === 'concluida' ? 'concluída' : 'sem registros'}, ${rotuloModCurto(t.mod)})</span></li>`).join('')}</ul></details>` : '';

  return `<section class="painel" aria-labelledby="t-turmas">
    <div class="painel-cab"><div><h2 id="t-turmas">Turmas e disciplinas</h2><p class="sub">Clique em uma turma para ver as disciplinas. As piores aparecem primeiro.</p></div>
      <div class="segmentado" role="group" aria-label="Turmas exibidas">
        <button type="button" data-acao="filtro-turmas" data-valor="todas" aria-pressed="${!somentePend}">Todas (${r.turmas.length})</button>
        <button type="button" data-acao="filtro-turmas" data-valor="pend" aria-pressed="${!!somentePend}">Com pendência (${contagem.risco + contagem.atencao})</button>
      </div></div>
    <div class="painel-corpo">
      ${htmlSegmentos(FAIXAS.map(s => ({ rotulo: INFO_FAIXA[s].rotulo, valor: contagem[s], classe: INFO_FAIXA[s].classe, icone: INFO_FAIXA[s].icone })), { rotuloTotal: `${r.turmas.length} turmas` })}
      <div class="tabela-envolve" style="margin-top:12px"><table class="tabela" id="tabelaTurmas">
        <caption class="vh">Turmas de ${esc(r.u.exibicao)}</caption>
        <thead><tr>${cab}</tr></thead>
        <tbody>${linhas || `<tr><td colspan="6"><div class="vazio">Nenhuma turma com os filtros atuais.</div></td></tr>`}</tbody>
      </table></div>
      ${notaExcl}
    </div></section>`;
}

/* ------------------------------------------------------------------ docentes e alunos */

function htmlDocentes(r) {
  const prof = [...r.professores].sort((a, b) => a.pct - b.pct);
  const corpo = prof.length
    ? htmlSegmentos(FAIXAS.map(s => ({ rotulo: INFO_FAIXA_PROF[s].rotulo, valor: r.contaProf[s], classe: INFO_FAIXA[s].classe, icone: INFO_FAIXA[s].icone })), { rotuloTotal: `${prof.length} docentes` }) +
      `<div class="docentes-grade" style="margin-top:12px">${prof.map(p => {
        const info = INFO_FAIXA[p.faixa];
        return `<div class="docente ${info.classe}" ${dica(p.exibicao, fmtPct(p.pct), [INFO_FAIXA_PROF[p.faixa].rotulo, `${fmtNum(p.reg)} de ${fmtNum(p.esp)} h registradas`])}>
          <span class="nome">${esc(p.exibicao)}</span><span class="val">${iconeFaixa(p.faixa)} ${fmtPct(p.pct)}</span>
          <span class="medidor"><span style="width:${Math.min(100, p.pct).toFixed(1)}%"></span><i style="left:90%"></i></span>
          <span class="ch">${fmtNum(p.reg)} de ${fmtNum(p.esp)} h registradas</span></div>`;
      }).join('')}</div>`
    : `<p class="fraco">Nenhum arquivo de professores desta unidade em public/professores.</p>`;
  return `<section class="painel" aria-labelledby="t-doc-e"><div class="painel-cab"><div><h2 id="t-doc-e">Docentes</h2>
    <p class="sub">Carga horária registrada sobre a esperada. Risco abaixo de 70%, atenção de 70% a 89,9%, conforme de 90% a 100%. A marca no trilho indica 90%.</p></div></div>
    <div class="painel-corpo">${corpo}</div></section>`;
}

function htmlAlunos(r) {
  const ev = [...r.evasao].sort((a, b) => CATEGORIAS_EVASAO.indexOf(a.categoria) - CATEGORIAS_EVASAO.indexOf(b.categoria) || a.exibicao.localeCompare(b.exibicao, 'pt-BR'));
  const corpo = ev.length ? `<div class="tabela-envolve"><table class="tabela"><thead><tr><th>Aluno</th><th>Etapa</th><th>RA</th><th>Classificação</th><th>Situação</th></tr></thead>
    <tbody>${ev.map(a => { const i = INFO_EVASAO[a.categoria]; return `<tr><td><b>${esc(a.exibicao)}</b></td><td>${esc(a.etapa || '–')}</td><td class="num">${esc(a.ra || '–')}</td><td><span class="selo ${i.classe}"><span class="icone-st" aria-hidden="true">${i.icone}</span>${i.rotulo}</span></td><td>${esc(a.situacao || '–')}</td></tr>`; }).join('')}</tbody></table></div>`
    : `<p class="fraco">Nenhum aluno desta unidade nos arquivos de public/evasao.</p>`;
  return `<section class="painel" aria-labelledby="t-alu-e"><div class="painel-cab"><div><h2 id="t-alu-e">Alunos em risco de evasão</h2>
    <p class="sub">${ev.length} aluno(s) nos relatórios de evasão enviados.</p></div></div><div class="painel-corpo">${corpo}</div></section>`;
}

/* ------------------------------------------------------------------ ações */

export const acoes = {
  'selecionar-escola'(alvo, ctx) {
    ctx.estado.escola = alvo.dataset.id;
    ctx.estado.turmaAberta = null;
    history.pushState(null, '', `#/escolas?escola=${encodeURIComponent(alvo.dataset.id)}${ctx.estado.modalidade !== 'todos' ? '&mod=' + ctx.estado.modalidade : ''}`);
    document.querySelectorAll('.item-escola').forEach(b => b.toggleAttribute('aria-current', b.dataset.id === alvo.dataset.id));
    document.querySelectorAll('.item-escola[aria-current]').forEach(b => b.setAttribute('aria-current', 'true'));
    renderizarDetalhe();
    if (window.matchMedia('(max-width: 1180px)').matches) document.getElementById('detalheEscola')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  'abrir-turma'(alvo, ctx) {
    const nome = alvo.dataset.turma;
    ctx.estado.turmaAberta = ctx.estado.turmaAberta === nome ? null : nome;
    renderizarDetalhe();
    document.querySelector(`#tabelaTurmas tr[data-turma="${CSS.escape(nome)}"]`)?.focus({ preventScroll: true });
  },
  'ordenar-turmas'(alvo, ctx) {
    const col = alvo.dataset.col;
    const ord = ctx.estado.ordemTurmas || { col: 'pct', dir: 1 };
    ctx.estado.ordemTurmas = ord.col === col ? { col, dir: -ord.dir } : { col, dir: col === 'nome' || col === 'pct' ? 1 : -1 };
    renderizarDetalhe();
  },
  'filtro-turmas'(alvo, ctx) {
    ctx.estado.somentePendencias = alvo.dataset.valor === 'pend';
    renderizarDetalhe();
  },
  'mais-filtros'(alvo, ctx) {
    ctx.estado.filtros.mais = !ctx.estado.filtros.mais;
    const extra = document.getElementById('filtrosExtra');
    extra.style.display = ctx.estado.filtros.mais ? 'flex' : 'none';
    alvo.setAttribute('aria-expanded', String(ctx.estado.filtros.mais));
  },
  'limpar-filtros'(alvo, ctx) {
    Object.assign(ctx.estado.filtros, { busca: '', turma: '', pendencia: 'todas', prof: 'todos', evasao: 'todos', situacao: 'todas', ordem: 'maior' });
    ctx.renderizar();
  },
  'rel-escola'(alvo, ctx) { gerarRelatorio(ctx, { tipo: 'escola', formato: alvo.dataset.formato, escola: ctx.estado.escola }, alvo); },
  'rel-pendencias'(alvo, ctx) { gerarRelatorio(ctx, { tipo: 'pendencias', formato: 'pdf', escola: ctx.estado.escola }, alvo); },
  'rel-opcoes'(alvo, ctx) {
    ctx.estado.relatorio = { ...(ctx.estado.relatorio || {}), tipo: 'escola', escola: ctx.estado.escola };
    ctx.irPara('relatorios');
  }
};

// Teclado: Enter ou espaço abre a turma focada.
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof Element && e.target.matches('#tabelaTurmas tr.expansivel')) {
    e.preventDefault();
    e.target.click();
  }
});
