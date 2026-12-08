// Build do painel: processa as planilhas e monta a pasta dist/ publicada na Vercel.
// Uso: npm run build
//
// O que vai para dist/:
//   index.html, assets/ (interface) e dados.json (dados já processados).
// As planilhas originais NÃO são publicadas: elas contêm CPF de professores e
// arquivos muito grandes; o navegador recebe apenas o necessário.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processarTudo } from './processar-dados.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(raiz, 'dist');

function copiar(origem, destino) {
  const info = fs.statSync(origem);
  if (info.isDirectory()) {
    fs.mkdirSync(destino, { recursive: true });
    for (const f of fs.readdirSync(origem)) {
      if (f.startsWith('.')) continue;
      copiar(path.join(origem, f), path.join(destino, f));
    }
  } else fs.copyFileSync(origem, destino);
}

const inicio = Date.now();
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

const dados = processarTudo(path.join(raiz, 'public'));
fs.writeFileSync(path.join(dist, 'dados.json'), JSON.stringify(dados));

copiar(path.join(raiz, 'index.html'), path.join(dist, 'index.html'));
copiar(path.join(raiz, 'assets'), path.join(dist, 'assets'));

const f = dados.fontes;
console.log('\nPainel 21ª GRE — build concluído em', ((Date.now() - inicio) / 1000).toFixed(1), 's');
console.log(`  Escolas/anexos: ${dados.unidades.length} (de ${f.escolas.length} planilha(s) em public/dados)`);
console.log(`  Professores:    ${dados.professores.length} (de ${f.professores.length} CSV em public/professores)`);
console.log(`  Alunos em risco: ${dados.evasao.length} (de ${f.evasao.length} CSV em public/evasao)`);
console.log(`  Planilha GRE:   ${f.gre || 'nenhuma em public/gre'}${dados.gres?.parcial ? ` (mês parcial: ${dados.gres.parcial})` : ''}`);
console.log(`  dados.json:     ${(fs.statSync(path.join(dist, 'dados.json')).size / 1024).toFixed(0)} KB`);
if (dados.avisos.length) {
  console.log('\nAvisos:');
  for (const a of dados.avisos) console.log('  - ' + a);
}
console.log('');
