# Sistema 21ª GRE — Registro de Aulas (versão 3)

Painel da 21ª GRE com o registro de aulas previstas e confirmadas por escola, turma e disciplina, a situação dos docentes, os alunos em risco de evasão, a evolução mês a mês em comparação com as demais GREs e uma central de relatórios em PDF e Excel.

## Como atualizar os dados

O fluxo é o mesmo de antes: coloque os arquivos nas pastas abaixo, envie para o GitHub e a Vercel publica sozinha.

| Pasta | O que colocar | Colunas usadas |
|---|---|---|
| `public/dados/` | Uma planilha `.xlsx` por escola (relatório de aulas previstas e confirmadas) | Escola, inepEscola, idturma, Turma, Disciplina, Carga Horária Total (H), Aulas Confirmadas, Aguardando Confirmação (H) |
| `public/professores/` | CSV de professores por escola | PROFESSOR, INEP, ESCOLA, CH REGIS., CH ESP., %REGISTRADO |
| `public/evasao/` | CSV de alunos em risco de evasão | ESCOLA, ETAPA, RA, ALUNO, CLASS., SIT. |
| `public/gre/` | A planilha geral da SEDUC ("Registros de aulas") | abas "GRE (Geral)", "Geral" e as abas mensais (022026, 032026…) |

Os nomes dos arquivos não importam. Os CSVs podem estar em UTF-8 ou no padrão do Excel (Windows-1252), separados por vírgula ou ponto e vírgula. Se a mesma escola for enviada duas vezes, as turmas repetidas são contadas uma vez só. Arquivos com problema são ignorados e aparecem como aviso no fim do build e na tela inicial do painel.

## Como publicar na Vercel

As configurações continuam as mesmas:

- Framework Preset: **Other**
- Build Command: `npm run build`
- Output Directory: `dist`
- Install Command: `npm install` (o projeto não tem dependências)

## Como conferir no computador antes de publicar

Com o Node.js 18 ou mais recente instalado, rode na pasta do projeto:

```
npm run dev
```

e abra http://localhost:4173.

## O que mudou nesta versão

**Mais rápido.** As planilhas agora são lidas uma única vez, durante o build, e viram um arquivo `dados.json` compacto. Antes, cada acesso baixava e processava todas as planilhas no navegador, inclusive a planilha da SEDUC com mais de 20 MB.

**Mais seguro.** As planilhas originais não são mais publicadas no site. Antes, qualquer pessoa com o endereço conseguia baixar os CSVs de professores com CPF.

**Sem dependências externas.** Os PDFs e as planilhas Excel são gerados pelo próprio painel, sem bibliotecas carregadas de CDN, e funcionam mesmo em redes que bloqueiam esses serviços.

**Visualização mais dinâmica:**

- Visão geral com a régua de metas (cada escola como um ponto em relação à meta), o ranking, a 21ª GRE mês a mês comparada às demais GREs e a lista de onde agir primeiro.
- O ranking pode ser visto em barras ou em cartões lado a lado (na horizontal, como na versão anterior). A escolha fica salva no navegador, e o botão "Baixar PDF" do próprio ranking gera o relatório com as duas visualizações.
- Aba Escolas com busca, filtros, ordenação, gráfico mês a mês da escola, turmas ordenáveis com mini gráficos e disciplinas ao clicar.
- Aba Evolução mensal com o ranking anual das GREs em cartões lado a lado, o ranking por mês (um cartão por mês com todas as GREs, a 21ª GRE destacada), a animação do ranking mês a mês (incluindo a média do ano), tabelas de calor das escolas (carga horária total, Português e Matemática) e das etapas. Os botões "Baixar PDF" e "Excel" desses rankings geram o relatório Ranking das GREs.
- Aba Alunos em risco com gráficos por escola e por etapa, filtros e a relação nominal.
- Dicas ao passar o mouse, tema escuro, uso no celular e endereços que abrem direto uma escola (ex.: `#/escolas?escola=ceti-santa-ines`).

**Relatórios melhores:**

- Nove relatórios: Panorama da GRE, Ranking das escolas (cartões e barras em folha deitada), Ranking das GREs (ranking anual, posição da 21ª GRE em cada mês, comparação com o 1º lugar e a média, e um cartão por mês), Relatório da escola, Pendências (de uma escola ou de todas), Registros dos docentes, Alunos em risco, Evolução mensal e Base completa (Excel).
- Todos com logotipo, número de emissão, data, metas usadas, campo de observações e encaminhamentos, e campos de assinatura opcionais.
- Versão em Excel com abas, filtros, primeira linha congelada e cores de situação.
- Nas tabelas de disciplinas (tela, PDF e Excel), a coluna "Faltam p/ meta" mostra quantas aulas ainda precisam ser confirmadas para a disciplina atingir a meta da turma.
- Histórico de relatórios: cada emissão fica registrada com número, data, escopo, responsável e observações. Dá para emitir de novo com os dados atuais e exportar o histórico em Excel. O histórico fica salvo no navegador de quem emitiu.

**Correções:**

- A data do cabeçalho e dos PDFs era fixa no código; agora mostra quando os dados foram processados.
- Alunos "INATIVO" apareciam em verde como "Regular"; agora têm categoria própria.
- O PDF da escola usava uma regra diferente da tela para associar professores e alunos (afetava os anexos do Florestan).
- A opção "Ordenar por mais pendências" não funcionava.
- O mês em andamento (com valores parciais) é sinalizado e não entra nas médias anuais.

## Regras mantidas

- Situação em relação à meta: risco (3 pontos ou mais abaixo), atenção (menos de 3 abaixo), conforme (da meta até 3 acima), acima da meta (3 ou mais acima).
- Metas padrão: 93% no ensino regular e 85% em EJA e Alfabetiza. Cada pessoa pode ajustar as suas em "Metas", no alto da página.
- Turmas de EJA e Alfabetiza já concluídas (99,5% ou mais) e turmas sem nenhum registro não entram no cálculo. O painel mostra quais são.
- Docentes: risco abaixo de 70%, atenção de 70% a 89,9%, conforme de 90% a 100%, acima da carga prevista acima de 100%.
- Anexos Arthur Medeiros Carneiro e Areolino Leoncio da Silva aparecem separados da sede do CETI Florestan Fernandes.

## Onde ajustar

- Nomes da equipe (cabeçalho e rodapé dos relatórios): `assets/js/config.js`
- Metas padrão e regras de processamento: início de `scripts/processar-dados.js`
- Link do relatório de professores: `index.html`

## Estrutura

```
index.html                 página do painel
assets/                    estilos, scripts, logotipo e fonte (Source Sans 3, licença SIL OFL)
public/                    planilhas de entrada (não são publicadas)
scripts/build.js           gera a pasta dist/ publicada
scripts/processar-dados.js regras de negócio aplicadas às planilhas
scripts/leitor-planilhas.js leitor de .xlsx e .csv sem dependências
scripts/servidor.js        servidor local para conferência
```

## Observação sobre privacidade

O site publicado continua aberto a quem tiver o endereço, e o `dados.json` contém nomes de professores e alunos (sem CPF). Se o acesso precisar ser restrito, veja as opções de proteção de acesso (Deployment Protection) disponíveis no plano da Vercel usado pela GRE.
