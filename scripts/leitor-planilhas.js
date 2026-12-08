// Leitor de planilhas sem dependências externas.
// Lê arquivos .xlsx (ZIP + XML) e .csv usando apenas módulos nativos do Node.
// Usado somente durante o build: o navegador recebe os dados já processados.

import zlib from 'node:zlib';

/* ------------------------------------------------------------------ ZIP */

function abrirZip(buf) {
  let eocd = -1;
  const limite = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= limite; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('o arquivo não é um .xlsx válido (estrutura ZIP não encontrada)');

  let total = buf.readUInt16LE(eocd + 10);
  let inicioDiretorio = buf.readUInt32LE(eocd + 16);

  // ZIP64 (planilhas muito grandes)
  if (inicioDiretorio === 0xffffffff || total === 0xffff) {
    const loc = eocd - 20;
    if (loc >= 0 && buf.readUInt32LE(loc) === 0x07064b50) {
      const z64 = Number(buf.readBigUInt64LE(loc + 8));
      if (buf.readUInt32LE(z64) === 0x06064b50) {
        total = Number(buf.readBigUInt64LE(z64 + 32));
        inicioDiretorio = Number(buf.readBigUInt64LE(z64 + 48));
      }
    }
  }

  const entradas = new Map();
  let p = inicioDiretorio;
  for (let i = 0; i < total; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('diretório interno do .xlsx corrompido');
    const metodo = buf.readUInt16LE(p + 10);
    let tamComprimido = buf.readUInt32LE(p + 20);
    let tamanho = buf.readUInt32LE(p + 24);
    const tamNome = buf.readUInt16LE(p + 28);
    const tamExtra = buf.readUInt16LE(p + 30);
    const tamComentario = buf.readUInt16LE(p + 32);
    let deslocamento = buf.readUInt32LE(p + 42);
    const nome = buf.toString('utf8', p + 46, p + 46 + tamNome).replace(/\\/g, '/');
    if (tamComprimido === 0xffffffff || tamanho === 0xffffffff || deslocamento === 0xffffffff) {
      let e = p + 46 + tamNome;
      const fim = e + tamExtra;
      while (e + 4 <= fim) {
        const id = buf.readUInt16LE(e), len = buf.readUInt16LE(e + 2);
        if (id === 0x0001) {
          let q = e + 4;
          if (tamanho === 0xffffffff) { tamanho = Number(buf.readBigUInt64LE(q)); q += 8; }
          if (tamComprimido === 0xffffffff) { tamComprimido = Number(buf.readBigUInt64LE(q)); q += 8; }
          if (deslocamento === 0xffffffff) { deslocamento = Number(buf.readBigUInt64LE(q)); }
        }
        e += 4 + len;
      }
    }
    entradas.set(nome.toLowerCase(), { nome, metodo, tamComprimido, deslocamento });
    p += 46 + tamNome + tamExtra + tamComentario;
  }

  return {
    existe: nome => entradas.has(nome.toLowerCase()),
    texto(nome) {
      const e = entradas.get(nome.toLowerCase());
      if (!e) return null;
      const lo = e.deslocamento;
      if (buf.readUInt32LE(lo) !== 0x04034b50) throw new Error('entrada interna corrompida: ' + nome);
      const inicio = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
      const dados = buf.subarray(inicio, inicio + e.tamComprimido);
      if (e.metodo === 0) return dados.toString('utf8');
      if (e.metodo === 8) return zlib.inflateRawSync(dados).toString('utf8');
      throw new Error(`compressão ${e.metodo} não suportada (${nome})`);
    }
  };
}

/* ------------------------------------------------------------------ XML */

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodificar(s) {
  if (!s) return '';
  return s
    .replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
      if (e[0] !== '#') return ENTIDADES[e];
      const cod = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cod) ? String.fromCodePoint(cod) : '';
    })
    .replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
}

function atributos(texto) {
  const out = {};
  const re = /([\w:.-]+)\s*=\s*"([^"]*)"|([\w:.-]+)\s*=\s*'([^']*)'/g;
  let m;
  while ((m = re.exec(texto))) out[m[1] || m[3]] = decodificar(m[2] ?? m[4]);
  return out;
}

function textoDeRuns(xml) {
  // Concatena todos os <t> (texto simples ou rico), ignorando guias fonéticas.
  const limpo = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let saida = '';
  const re = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let m;
  while ((m = re.exec(limpo))) saida += m[1];
  return decodificar(saida);
}

function lerTextosCompartilhados(xml) {
  const lista = [];
  if (!xml) return lista;
  const re = /<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g;
  let m;
  while ((m = re.exec(xml))) lista.push(m[1] === undefined ? '' : textoDeRuns(m[1]));
  return lista;
}

function indiceColuna(letras) {
  let n = 0;
  for (let i = 0; i < letras.length; i++) n = n * 26 + (letras.charCodeAt(i) - 64);
  return n - 1;
}

const RE_LINHA = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
const RE_CELULA = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

function valorCelula(attrs, interno, textos) {
  const tipo = (/\bt="([^"]*)"/.exec(attrs) || [])[1] || 'n';
  if (tipo === 'inlineStr') return textoDeRuns(interno || '');
  const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(interno || '');
  if (!v) return null;
  const bruto = v[1];
  if (tipo === 's') return textos[parseInt(bruto, 10)] ?? '';
  if (tipo === 'b') return bruto === '1';
  if (tipo === 'str' || tipo === 'e' || tipo === 'd') return decodificar(bruto);
  const num = Number(bruto);
  return Number.isFinite(num) ? num : decodificar(bruto);
}

/**
 * Converte o XML de uma aba em uma matriz de linhas.
 * `manterLinha(primeiroValor, indiceLinha)` permite descartar linhas cedo
 * (útil na planilha geral da SEDUC, que tem dezenas de milhares de linhas).
 */
function lerAba(xml, textos, manterLinha) {
  const linhas = [];
  let proxima = 0;
  RE_LINHA.lastIndex = 0;
  let m;
  while ((m = RE_LINHA.exec(xml))) {
    const r = /\br="(\d+)"/.exec(m[1]);
    const idx = r ? parseInt(r[1], 10) - 1 : proxima;
    proxima = idx + 1;
    const corpo = m[2] || '';
    const linha = [];
    const re = new RegExp(RE_CELULA.source, 'g');
    let c, col = 0, primeira = true;
    while ((c = re.exec(corpo))) {
      const ref = /\br="([A-Z]+)\d+"/.exec(c[1]);
      const ci = ref ? indiceColuna(ref[1]) : col;
      col = ci + 1;
      const valor = valorCelula(c[1], c[2], textos);
      if (primeira) {
        primeira = false;
        if (manterLinha && idx > 0 && ci === 0 && !manterLinha(valor, idx)) { linha.length = 0; linha.descartada = true; break; }
      }
      linha[ci] = valor;
    }
    if (linha.descartada) continue;
    for (let i = 0; i < linha.length; i++) if (linha[i] === undefined) linha[i] = null;
    linhas[idx] = linha;
  }
  for (let i = 0; i < linhas.length; i++) if (!linhas[i]) linhas[i] = [];
  return linhas;
}

/**
 * Abre um .xlsx e devolve { abas: [nomes], ler(nomeOuIndice, opcoes) -> matriz }.
 */
export function abrirXlsx(buffer) {
  const zip = abrirZip(buffer);
  const wbXml = zip.texto('xl/workbook.xml');
  if (!wbXml) throw new Error('xl/workbook.xml não encontrado');
  const relsXml = zip.texto('xl/_rels/workbook.xml.rels') || '';
  const rels = {};
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const a = atributos(m[1]);
    if (a.Id) rels[a.Id] = a.Target;
  }
  const abas = [];
  for (const m of wbXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const a = atributos(m[1]);
    const rid = a['r:id'] || Object.entries(a).find(([k]) => /(^|:)id$/.test(k) && k !== 'sheetId')?.[1];
    let alvo = rels[rid] || '';
    if (alvo.startsWith('/')) alvo = alvo.slice(1);
    else if (alvo && !alvo.startsWith('xl/')) alvo = 'xl/' + alvo;
    abas.push({ nome: a.name, caminho: alvo });
  }
  let textos = null;
  const garantirTextos = () => (textos ??= lerTextosCompartilhados(zip.texto('xl/sharedStrings.xml')));
  return {
    abas: abas.map(a => a.nome),
    ler(qual = 0, opcoes = {}) {
      const aba = typeof qual === 'number' ? abas[qual] : abas.find(a => a.nome === qual);
      if (!aba) return null;
      const xml = zip.texto(aba.caminho);
      if (!xml) return [];
      return lerAba(xml, garantirTextos(), opcoes.manterLinha);
    }
  };
}

/* ------------------------------------------------------------------ CSV */

export function decodificarTexto(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^﻿/, '');
  } catch {
    // CSV salvo pelo Excel em português costuma vir em Windows-1252.
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

export function lerCsv(texto) {
  texto = String(texto || '').replace(/^﻿/, '');
  const primeiraLinha = texto.split(/\r?\n/, 1)[0] || '';
  const contar = ch => primeiraLinha.split(ch).length - 1;
  const sep = contar(';') > contar(',') ? ';' : contar('\t') > contar(',') ? '\t' : ',';
  const linhas = [];
  let linha = [], campo = '', aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false;
      } else campo += ch;
    } else if (ch === '"' && campo === '') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some(v => v.trim() !== '')) linhas.push(linha);
      linha = [];
    } else campo += ch;
  }
  linha.push(campo);
  if (linha.some(v => v.trim() !== '')) linhas.push(linha);
  return linhas;
}
