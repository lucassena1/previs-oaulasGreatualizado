// Gerador de PDF sem dependências externas.
// Usa as fontes padrão Helvetica e Helvetica-Bold (codificação WinAnsi, que
// cobre todos os acentos do português), desenha tabelas com quebra de página,
// formas e imagens JPEG. Coordenadas em milímetros, a partir do canto superior esquerdo.

const MM = 72 / 25.4;
const PT_MM = 25.4 / 72;

// Larguras (por 1000 unidades) dos caracteres 32 a 255 em WinAnsi (extraídas das métricas AFM padrão).
const LARGURAS = {
  normal: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],
  negrito: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]
};

const CP1252 = {
  0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88,
  0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93,
  0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B,
  0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F
};
const TROCAS = { '≥': '>=', '≤': '<=', '→': '->', '←': '<-', '✓': 'v', '✕': 'x', '▼': 'v', '▲': '^', '◆': '*', '●': 'o', ' ': ' ', '\t': ' ', '​': '' };

/** Converte texto Unicode em bytes WinAnsi (um caractere por byte). */
export function paraWinAnsi(str) {
  let out = '';
  for (const ch of String(str ?? '')) {
    const c = ch.codePointAt(0);
    if (c >= 32 && c < 127) out += ch;
    else if (c >= 160 && c <= 255) out += String.fromCharCode(c);
    else if (CP1252[c]) out += String.fromCharCode(CP1252[c]);
    else if (TROCAS[ch] !== undefined) out += TROCAS[ch];
    else if (c === 10 || c === 13) out += ' ';
    else {
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      out += base && base.codePointAt(0) < 256 && base.codePointAt(0) >= 32 ? base : '?';
    }
  }
  return out;
}

const escaparPdf = s => s.replace(/[\\()]/g, m => '\\' + m);

function rgb(hex) {
  const h = String(hex || '#000').replace('#', '');
  const n = h.length === 3 ? h.split('').map(x => x + x).join('') : h.padEnd(6, '0');
  return [0, 2, 4].map(i => (parseInt(n.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
}

function dimensoesJpeg(b) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xFF) { i++; continue; }
    const marcador = b[i + 1];
    const tam = (b[i + 2] << 8) | b[i + 3];
    if (marcador >= 0xC0 && marcador <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(marcador)) {
      return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], componentes: b[i + 9] };
    }
    i += 2 + tam;
  }
  return null;
}

async function comprimir(texto) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const bytes = bytesDe(texto);
    const fluxo = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(fluxo).arrayBuffer());
  } catch { return null; }
}

function bytesDe(texto) {
  const b = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i++) b[i] = texto.charCodeAt(i) & 0xFF;
  return b;
}

function textoUtf16(s) {
  let hex = 'FEFF';
  for (const ch of String(s)) {
    const c = ch.codePointAt(0);
    if (c > 0xFFFF) { const v = c - 0x10000; hex += ((0xD800 + (v >> 10)).toString(16) + (0xDC00 + (v & 0x3FF)).toString(16)).toUpperCase(); }
    else hex += c.toString(16).padStart(4, '0').toUpperCase();
  }
  return `<${hex}>`;
}

export class PDF {
  constructor({ paisagem = false, margens = {} } = {}) {
    this.W = paisagem ? 297 : 210;
    this.H = paisagem ? 210 : 297;
    this.m = { e: 14, d: 14, t: 14, b: 16, ...margens };
    this.paginas = [];
    this.imagens = new Map();
    this.atual = -1;
    this.y = this.m.t;
    this.aoNovaPagina = null;
  }

  get largUtil() { return this.W - this.m.e - this.m.d; }

  novaPagina() {
    this.paginas.push([]);
    this.atual = this.paginas.length - 1;
    this.y = this.m.t;
    if (this.aoNovaPagina) this.aoNovaPagina(this, this.paginas.length);
    return this;
  }

  op(s) { this.paginas[this.atual].push(s); }
  X(x) { return (x * MM).toFixed(2); }
  Y(y) { return ((this.H - y) * MM).toFixed(2); }
  P(x, y) { return `${this.X(x)} ${this.Y(y)}`; }

  cabe(altura) { return this.y + altura <= this.H - this.m.b; }
  garantir(altura) { if (!this.cabe(altura)) this.novaPagina(); return this.y; }

  /* ---------------------------------------------------------- formas */

  _pintura(fundo, borda, espessura) {
    if (fundo) this.op(`${rgb(fundo)} rg`);
    if (borda) this.op(`${rgb(borda)} RG ${(espessura * MM).toFixed(2)} w`);
    return fundo && borda ? 'B' : fundo ? 'f' : 'S';
  }

  retangulo(x, y, w, h, { fundo, borda, espessura = 0.25, raio = 0 } = {}) {
    if ((!fundo && !borda) || w <= 0 || h <= 0) return;
    const pintura = this._pintura(fundo, borda, espessura);
    if (raio > 0) this._arredondado(x, y, w, h, raio);
    else this.op(`${this.X(x)} ${this.Y(y + h)} ${(w * MM).toFixed(2)} ${(h * MM).toFixed(2)} re`);
    this.op(pintura);
  }

  _arredondado(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    const k = 0.5523 * r, P = (a, b) => this.P(a, b);
    this.op(`${P(x + r, y)} m ${P(x + w - r, y)} l ${P(x + w - r + k, y)} ${P(x + w, y + r - k)} ${P(x + w, y + r)} c`);
    this.op(`${P(x + w, y + h - r)} l ${P(x + w, y + h - r + k)} ${P(x + w - r + k, y + h)} ${P(x + w - r, y + h)} c`);
    this.op(`${P(x + r, y + h)} l ${P(x + r - k, y + h)} ${P(x, y + h - r + k)} ${P(x, y + h - r)} c`);
    this.op(`${P(x, y + r)} l ${P(x, y + r - k)} ${P(x + r - k, y)} ${P(x + r, y)} c h`);
  }

  linha(x1, y1, x2, y2, { cor = '#c9d2dd', espessura = 0.25 } = {}) {
    this.op(`${rgb(cor)} RG ${(espessura * MM).toFixed(2)} w ${this.P(x1, y1)} m ${this.P(x2, y2)} l S`);
  }

  polilinha(pontos, { cor = '#1f6fd1', espessura = 0.5 } = {}) {
    if (pontos.length < 2) return;
    this.op(`${rgb(cor)} RG ${(espessura * MM).toFixed(2)} w 1 J 1 j ${pontos.map((p, i) => `${this.P(p[0], p[1])} ${i ? 'l' : 'm'}`).join(' ')} S 0 J 0 j`);
  }

  poligono(pontos, { fundo, borda, espessura = 0.25 } = {}) {
    const pintura = this._pintura(fundo, borda, espessura);
    this.op(pontos.map((p, i) => `${this.P(p[0], p[1])} ${i ? 'l' : 'm'}`).join(' ') + ' h ' + pintura);
  }

  circulo(cx, cy, r, { fundo, borda, espessura = 0.25 } = {}) {
    const pintura = this._pintura(fundo, borda, espessura);
    const k = 0.5523 * r, P = (a, b) => this.P(a, b);
    this.op(`${P(cx + r, cy)} m ${P(cx + r, cy + k)} ${P(cx + k, cy + r)} ${P(cx, cy + r)} c ${P(cx - k, cy + r)} ${P(cx - r, cy + k)} ${P(cx - r, cy)} c`);
    this.op(`${P(cx - r, cy - k)} ${P(cx - k, cy - r)} ${P(cx, cy - r)} c ${P(cx + k, cy - r)} ${P(cx + r, cy - k)} ${P(cx + r, cy)} c h ${pintura}`);
  }

  /** Símbolos de situação: triângulo para baixo, losango, círculo, triângulo para cima. */
  forma(tipo, cx, cy, r, cor, contorno) {
    const o = { fundo: cor, borda: contorno, espessura: 0.35 };
    if (tipo === 'triangulo-baixo') this.poligono([[cx - r * 1.12, cy - r * .82], [cx + r * 1.12, cy - r * .82], [cx, cy + r * 1.1]], o);
    else if (tipo === 'triangulo-cima') this.poligono([[cx - r * 1.12, cy + r * .82], [cx + r * 1.12, cy + r * .82], [cx, cy - r * 1.1]], o);
    else if (tipo === 'losango') this.poligono([[cx, cy - r * 1.22], [cx + r * 1.22, cy], [cx, cy + r * 1.22], [cx - r * 1.22, cy]], o);
    else if (tipo === 'quadrado') this.retangulo(cx - r * .9, cy - r * .9, r * 1.8, r * 1.8, o);
    else this.circulo(cx, cy, r, o);
  }

  /* ---------------------------------------------------------- texto */

  largura(str, tamanho = 10, negrito = false, convertido = false) {
    const s = convertido ? str : paraWinAnsi(str);
    const t = LARGURAS[negrito ? 'negrito' : 'normal'];
    let soma = 0;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c >= 32) soma += t[c - 32] || 0; }
    return soma / 1000 * tamanho * PT_MM;
  }

  _truncar(s, max, tamanho, negrito) {
    if (this.largura(s, tamanho, negrito, true) <= max) return s;
    const r = '\x85';
    while (s.length > 1 && this.largura(s + r, tamanho, negrito, true) > max) s = s.slice(0, -1);
    return s.trimEnd() + r;
  }

  texto(str, x, y, { tamanho = 10, negrito = false, cor = '#17233a', alinhar = 'esquerda', max } = {}) {
    let s = paraWinAnsi(str);
    if (max) s = this._truncar(s, max, tamanho, negrito);
    const w = this.largura(s, tamanho, negrito, true);
    const x0 = alinhar === 'centro' ? x - w / 2 : alinhar === 'direita' ? x - w : x;
    this.op(`BT /${negrito ? 'F2' : 'F1'} ${tamanho} Tf ${rgb(cor)} rg ${this.P(x0, y)} Td (${escaparPdf(s)}) Tj ET`);
    return w;
  }

  /** Quebra o texto em linhas que cabem na largura (em mm). */
  quebrar(str, largura, tamanho = 10, negrito = false) {
    const linhas = [];
    for (const paragrafo of String(str ?? '').split(/\n/)) {
      const palavras = paraWinAnsi(paragrafo).split(' ');
      let atual = '';
      for (let p of palavras) {
        const tentativa = atual ? atual + ' ' + p : p;
        if (this.largura(tentativa, tamanho, negrito, true) <= largura) { atual = tentativa; continue; }
        if (atual) linhas.push(atual);
        while (this.largura(p, tamanho, negrito, true) > largura && p.length > 1) {
          let corte = p.length - 1;
          while (corte > 1 && this.largura(p.slice(0, corte), tamanho, negrito, true) > largura) corte--;
          linhas.push(p.slice(0, corte));
          p = p.slice(corte);
        }
        atual = p;
      }
      linhas.push(atual);
    }
    return linhas;
  }

  /** Escreve um parágrafo a partir de this.y (ou y informado) e avança this.y. */
  paragrafo(str, { x = this.m.e, largura = this.largUtil, tamanho = 10, negrito = false, cor = '#17233a', entrelinha = 1.38, quebrarPagina = true } = {}) {
    const lh = tamanho * PT_MM * entrelinha;
    for (const l of this.quebrar(str, largura, tamanho, negrito)) {
      if (quebrarPagina && !this.cabe(lh)) this.novaPagina();
      this.op(`BT /${negrito ? 'F2' : 'F1'} ${tamanho} Tf ${rgb(cor)} rg ${this.P(x, this.y + tamanho * PT_MM * 0.8)} Td (${escaparPdf(l)}) Tj ET`);
      this.y += lh;
    }
    return this.y;
  }

  /* ---------------------------------------------------------- imagem */

  imagemJpeg(nome, bytes, x, y, w, h) {
    if (!this.imagens.has(nome)) {
      const d = dimensoesJpeg(bytes);
      if (!d) return;
      this.imagens.set(nome, { bytes, ...d });
    }
    const img = this.imagens.get(nome);
    if (h === undefined) h = w * img.h / img.w;
    this.op(`q ${(w * MM).toFixed(2)} 0 0 ${(h * MM).toFixed(2)} ${this.X(x)} ${this.Y(y + h)} cm /${nome} Do Q`);
    return h;
  }

  /* ---------------------------------------------------------- tabela */

  /**
   * colunas: [{ titulo, largura (mm ou fração), alinhar, negrito }]
   * linhas: [[texto, ...]]
   * fundoLinha(i): cor de fundo da linha; celula(i, j, caixa): desenho próprio (retorne true para não escrever o texto).
   */
  tabela({ colunas, linhas, x = this.m.e, largura = this.largUtil, tamanho = 8.2, tamanhoCab = 7.8, pad = 1.5,
    cabFundo = '#17233a', cabCor = '#ffffff', zebra = '#f4f6f9', linhaCor = '#dfe5ec', fundoLinha, celula, minAltura = 0 }) {
    const fixas = colunas.reduce((s, c) => s + (c.largura > 1 ? c.largura : 0), 0);
    const fracoes = colunas.reduce((s, c) => s + (c.largura && c.largura <= 1 ? c.largura : 0), 0);
    const livres = colunas.filter(c => !c.largura).length;
    const resto = Math.max(0, largura - fixas - fracoes * largura);
    const larg = colunas.map(c => c.largura > 1 ? c.largura : c.largura ? c.largura * largura : resto / Math.max(1, livres));
    const lh = tamanho * PT_MM * 1.28, lhCab = tamanhoCab * PT_MM * 1.25;

    const desenharCab = () => {
      const quebras = colunas.map((c, j) => this.quebrar(c.titulo, larg[j] - pad * 2, tamanhoCab, true));
      const h = Math.max(...quebras.map(q => q.length)) * lhCab + pad * 2;
      this.retangulo(x, this.y, largura, h, { fundo: cabFundo });
      let cx = x;
      quebras.forEach((q, j) => {
        const al = colunas[j].alinhar || 'esquerda';
        q.forEach((l, k) => {
          const w = this.largura(l, tamanhoCab, true, true);
          const tx = al === 'direita' ? cx + larg[j] - pad - w : al === 'centro' ? cx + (larg[j] - w) / 2 : cx + pad;
          this.op(`BT /F2 ${tamanhoCab} Tf ${rgb(cabCor)} rg ${this.P(tx, this.y + pad + k * lhCab + tamanhoCab * PT_MM * .8)} Td (${escaparPdf(l)}) Tj ET`);
        });
        cx += larg[j];
      });
      this.y += h;
    };

    if (!this.cabe(lh * 3 + pad * 4)) this.novaPagina();
    desenharCab();
    linhas.forEach((linha, i) => {
      const quebras = linha.map((v, j) => this.quebrar(v ?? '', larg[j] - pad * 2, tamanho, !!colunas[j].negrito));
      const h = Math.max(minAltura, Math.max(...quebras.map(q => q.length)) * lh + pad * 2);
      if (!this.cabe(h)) { this.novaPagina(); desenharCab(); }
      const fundo = fundoLinha ? fundoLinha(i) : (i % 2 ? zebra : null);
      if (fundo) this.retangulo(x, this.y, largura, h, { fundo });
      let cx = x;
      quebras.forEach((q, j) => {
        const caixa = { x: cx, y: this.y, w: larg[j], h, pad };
        const proprio = celula ? celula(i, j, caixa) : false;
        if (!proprio) {
          const al = colunas[j].alinhar || 'esquerda';
          const negrito = !!colunas[j].negrito;
          const alturaTexto = q.length * lh;
          const topo = this.y + (h - alturaTexto) / 2;
          q.forEach((l, k) => {
            const w = this.largura(l, tamanho, negrito, true);
            const tx = al === 'direita' ? cx + larg[j] - pad - w : al === 'centro' ? cx + (larg[j] - w) / 2 : cx + pad;
            this.op(`BT /${negrito ? 'F2' : 'F1'} ${tamanho} Tf ${rgb('#17233a')} rg ${this.P(tx, topo + k * lh + tamanho * PT_MM * .82)} Td (${escaparPdf(l)}) Tj ET`);
          });
        }
        cx += larg[j];
      });
      this.linha(x, this.y + h, x + largura, this.y + h, { cor: linhaCor, espessura: 0.2 });
      this.y += h;
    });
    return this.y;
  }

  /** Executa uma função em cada página (útil para rodapés com "página X de Y"). */
  emCadaPagina(fn) {
    const anterior = this.atual;
    for (let i = 0; i < this.paginas.length; i++) { this.atual = i; fn(i + 1, this.paginas.length); }
    this.atual = anterior;
  }

  /* ---------------------------------------------------------- saída */

  async gerar({ titulo = 'Relatório', autor = '', assunto = '' } = {}) {
    const partes = [];
    const deslocamentos = [];
    let tamanho = 0;
    const add = dado => { const b = typeof dado === 'string' ? bytesDe(dado) : dado; partes.push(b); tamanho += b.length; };
    const objeto = (n, corpo) => { deslocamentos[n] = tamanho; add(`${n} 0 obj\n`); for (const c of [].concat(corpo)) add(c); add('\nendobj\n'); };

    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const nImgs = this.imagens.size;
    const primeiroImg = 5;
    const primeiraPag = primeiroImg + nImgs;
    const idsPaginas = this.paginas.map((_, i) => primeiraPag + i * 2);
    const idInfo = primeiraPag + this.paginas.length * 2;

    objeto(1, '<< /Type /Catalog /Pages 2 0 R >>');
    objeto(2, `<< /Type /Pages /Kids [${idsPaginas.map(id => `${id} 0 R`).join(' ')}] /Count ${this.paginas.length} >>`);
    objeto(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objeto(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const nomesImg = [];
    let k = 0;
    for (const [nome, img] of this.imagens) {
      const espaco = img.componentes === 1 ? '/DeviceGray' : img.componentes === 4 ? '/DeviceCMYK /Decode [1 0 1 0 1 0 1 0]' : '/DeviceRGB';
      objeto(primeiroImg + k, [`<< /Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace ${espaco} /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`, img.bytes, '\nendstream']);
      nomesImg.push(`/${nome} ${primeiroImg + k} 0 R`);
      k++;
    }
    const recursos = `<< /Font << /F1 3 0 R /F2 4 0 R >>${nomesImg.length ? ` /XObject << ${nomesImg.join(' ')} >>` : ''} >>`;
    for (let i = 0; i < this.paginas.length; i++) {
      const id = idsPaginas[i];
      const conteudo = this.paginas[i].join('\n');
      const comprimido = await comprimir(conteudo);
      objeto(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${(this.W * MM).toFixed(2)} ${(this.H * MM).toFixed(2)}] /Resources ${recursos} /Contents ${id + 1} 0 R >>`);
      if (comprimido) objeto(id + 1, [`<< /Length ${comprimido.length} /Filter /FlateDecode >>\nstream\n`, comprimido, '\nendstream']);
      else objeto(id + 1, [`<< /Length ${conteudo.length} >>\nstream\n`, conteudo, '\nendstream']);
    }
    const agora = new Date();
    const z = n => String(n).padStart(2, '0');
    const fuso = -agora.getTimezoneOffset();
    const data = `D:${agora.getFullYear()}${z(agora.getMonth() + 1)}${z(agora.getDate())}${z(agora.getHours())}${z(agora.getMinutes())}${z(agora.getSeconds())}${fuso >= 0 ? '+' : '-'}${z(Math.floor(Math.abs(fuso) / 60))}'${z(Math.abs(fuso) % 60)}'`;
    objeto(idInfo, `<< /Title ${textoUtf16(titulo)} /Author ${textoUtf16(autor)} /Subject ${textoUtf16(assunto)} /Producer (Painel 21a GRE) /CreationDate (${data}) >>`);

    const inicioXref = tamanho;
    let xref = `xref\n0 ${idInfo + 1}\n0000000000 65535 f \n`;
    for (let n = 1; n <= idInfo; n++) xref += `${String(deslocamentos[n]).padStart(10, '0')} 00000 n \n`;
    add(xref);
    add(`trailer\n<< /Size ${idInfo + 1} /Root 1 0 R /Info ${idInfo} 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`);

    const saida = new Uint8Array(tamanho);
    let p = 0;
    for (const b of partes) { saida.set(b, p); p += b.length; }
    return saida;
  }
}
