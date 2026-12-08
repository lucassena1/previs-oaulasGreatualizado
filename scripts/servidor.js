// Servidor local para conferir o painel antes de publicar.
// Uso: npm run dev   (gera o build e abre em http://localhost:4173)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const porta = Number(process.env.PORT) || 4173;
const tipos = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon'
};

http.createServer((req, res) => {
  let caminho = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (caminho.endsWith('/')) caminho += 'index.html';
  const arquivo = path.join(raiz, path.normalize(caminho));
  if (!arquivo.startsWith(raiz)) { res.writeHead(403); res.end(); return; }
  fs.readFile(arquivo, (erro, conteudo) => {
    if (erro) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Não encontrado'); return; }
    res.writeHead(200, { 'Content-Type': tipos[path.extname(arquivo).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(conteudo);
  });
}).listen(porta, () => console.log(`Painel disponível em http://localhost:${porta}`));
