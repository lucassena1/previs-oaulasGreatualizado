// Gerador de planilhas .xlsx sem dependências externas.
// Cria pastas de trabalho com várias abas, cabeçalho formatado, filtros,
// primeira linha congelada, larguras de coluna e cores de situação.

const enc = new TextEncoder();

/* ------------------------------------------------------------------ ZIP (sem compressão) */

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = TABELA_CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

async function deflateRaw(dados) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const fluxo = new Blob([dados]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(fluxo).arrayBuffer());
  } catch { return null; }
}

async function zip(arquivos) {
  const agora = new Date();
  const hora = (agora.getHours() << 11) | (agora.getMinutes() << 5) | Math.floor(agora.getSeconds() / 2);
  const data = ((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate();
  const locais = [], centrais = [];
  let deslocamento = 0;
  for (const { nome, dados } of arquivos) {
    const nomeB = enc.encode(nome);
    const crc = crc32(dados);
    const comprimido = dados.length > 512 ? await deflateRaw(dados) : null;
    const usar = comprimido && comprimido.length < dados.length ? comprimido : dados;
    const metodo = usar === dados ? 0 : 8;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint16(8, metodo, true); local.setUint16(10, hora, true); local.setUint16(12, data, true);
    local.setUint32(14, crc, true); local.setUint32(18, usar.length, true); local.setUint32(22, dados.length, true);
    local.setUint16(26, nomeB.length, true); local.setUint16(28, 0, true);
    locais.push(new Uint8Array(local.buffer), nomeB, usar);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true); central.setUint16(10, metodo, true); central.setUint16(12, hora, true);
    central.setUint16(14, data, true); central.setUint32(16, crc, true); central.setUint32(20, usar.length, true);
    central.setUint32(24, dados.length, true); central.setUint16(28, nomeB.length, true);
    central.setUint32(42, deslocamento, true);
    centrais.push(new Uint8Array(central.buffer), nomeB);
    deslocamento += 30 + nomeB.length + usar.length;
  }
  const tamCentral = centrais.reduce((s, b) => s + b.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, arquivos.length, true); fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, tamCentral, true); fim.setUint32(16, deslocamento, true);
  const partes = [...locais, ...centrais, new Uint8Array(fim.buffer)];
  const total = partes.reduce((s, b) => s + b.length, 0);
  const saida = new Uint8Array(total);
  let p = 0;
  for (const b of partes) { saida.set(b, p); p += b.length; }
  return saida;
}

/* ------------------------------------------------------------------ XML */

const xml = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function coluna(n) {
  let s = '';
  n++;
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// Estilos (índices de cellXfs em styles.xml)
const E = { padrao: 0, cabecalho: 1, texto: 2, inteiro: 3, decimal: 4, pct: 5, titulo: 6, subtitulo: 7, negrito: 8 };
const SITUACOES = ['risco', 'atencao', 'conforme', 'acima', 'inativo'];
const estiloSituacao = (s, tipo) => {
  const i = SITUACOES.indexOf(s);
  if (i < 0) return null;
  return 9 + i * 2 + (tipo === 'pct' ? 1 : 0);
};

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="0.0%"/><numFmt numFmtId="165" formatCode="#,##0.0"/></numFmts>
<fonts count="5">
<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="14"/><color rgb="FF17233A"/><name val="Calibri"/><family val="2"/></font>
<font><sz val="10"/><color rgb="FF5A6779"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="9">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF17233A"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFDE2E2"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFF0C7"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFD9F1EE"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE9E3FC"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE6E9EE"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE7F0FC"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top/><bottom style="thin"><color rgb="FFD5DCE4"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="23">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="4" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="4" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="4" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="4" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="4" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="4" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="4" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="3" fontId="4" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="4" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="165" fontId="4" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function nomeAba(nome, usados) {
  let n = String(nome || 'Planilha').replace(/[\[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Planilha';
  let base = n, i = 2;
  while (usados.has(n.toLowerCase())) { const suf = ` (${i++})`; n = base.slice(0, 31 - suf.length) + suf; }
  usados.add(n.toLowerCase());
  return n;
}

/* ------------------------------------------------------------------ pasta de trabalho */

export class PastaExcel {
  constructor({ titulo = 'Relatório', autor = '' } = {}) {
    this.titulo = titulo;
    this.autor = autor;
    this.abas = [];
    this.usados = new Set();
  }

  /**
   * colunas: [{ titulo, largura, tipo: 'texto' | 'inteiro' | 'decimal' | 'pct' | 'negrito' }]
   *   (tipo 'pct' espera o valor em percentual, ex.: 84.7, e grava 0,847 formatado como %)
   * linhas: [[valores]]
   * situacao(i): 'risco' | 'atencao' | 'conforme' | 'acima' | 'inativo' — colore as colunas marcadas com `situacao: true`.
   */
  adicionarAba(nome, { titulo, subtitulo, colunas, linhas, situacao, paisagem = true }) {
    const nomeFinal = nomeAba(nome, this.usados);
    const rows = [];
    let r = 0;
    const inicio = [];
    if (titulo) inicio.push([{ v: titulo, s: E.titulo }]);
    if (subtitulo) for (const s of [].concat(subtitulo)) inicio.push([{ v: s, s: E.subtitulo }]);
    if (inicio.length) inicio.push([]);
    for (const l of inicio) rows.push({ r: ++r, celulas: l });
    const linhaCab = ++r;
    rows.push({ r: linhaCab, celulas: colunas.map(c => ({ v: c.titulo, s: E.cabecalho })), altura: 30 });
    linhas.forEach((linha, i) => {
      const sit = situacao ? situacao(i) : null;
      rows.push({
        r: ++r,
        celulas: colunas.map((c, j) => {
          let v = linha[j];
          let destaque = false;
          if (v && typeof v === 'object' && 'v' in v) { destaque = !!v.destaque; v = v.v; }
          let s = c.tipo === 'inteiro' ? E.inteiro : c.tipo === 'decimal' ? E.decimal : c.tipo === 'pct' ? E.pct : c.tipo === 'negrito' ? E.negrito : E.texto;
          if (c.tipo === 'pct' && typeof v === 'number') v = Math.round(v * 1e6) / 1e8;
          if (c.situacao && sit) s = estiloSituacao(sit, c.tipo) ?? s;
          if (destaque) s = c.tipo === 'pct' ? 21 : c.tipo === 'decimal' ? 22 : c.tipo === 'inteiro' ? 20 : 19;
          return { v, s };
        })
      });
    });
    const ultima = r;
    const ref = `A${linhaCab}:${coluna(colunas.length - 1)}${Math.max(ultima, linhaCab)}`;
    const linhasXml = rows.map(row => {
      const cels = row.celulas.map((c, j) => {
        const end = `${coluna(j)}${row.r}`;
        const v = c.v;
        if (v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return `<c r="${end}" s="${c.s ?? 0}"/>`;
        if (typeof v === 'number') return `<c r="${end}" s="${c.s ?? 0}"><v>${v}</v></c>`;
        if (typeof v === 'boolean') return `<c r="${end}" s="${c.s ?? 0}" t="b"><v>${v ? 1 : 0}</v></c>`;
        return `<c r="${end}" s="${c.s ?? 0}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
      }).join('');
      return `<row r="${row.r}"${row.altura ? ` ht="${row.altura}" customHeight="1"` : ''}>${cels}</row>`;
    }).join('');
    const cols = colunas.map((c, j) => `<col min="${j + 1}" max="${j + 1}" width="${c.largura || 14}" customWidth="1"/>`).join('');
    const corpo = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${coluna(colunas.length - 1)}${Math.max(ultima, 1)}"/>
<sheetViews><sheetView workbookViewId="0"${this.abas.length ? '' : ' tabSelected="1"'}><pane ySplit="${linhaCab}" topLeftCell="A${linhaCab + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${linhaCab + 1}" sqref="A${linhaCab + 1}"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${cols}</cols>
<sheetData>${linhasXml}</sheetData>
${linhas.length ? `<autoFilter ref="${ref}"/>` : ''}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="${paisagem ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
    this.abas.push({ nome: nomeFinal, xml: corpo, filtro: linhas.length ? ref : null });
    return this;
  }

  async gerar() {
    const n = this.abas.length;
    const agora = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const arquivos = [];
    const add = (nome, texto) => arquivos.push({ nome, dados: enc.encode(texto) });
    add('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${this.abas.map((a, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`);
    add('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`);
    add('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${xml(this.titulo)}</dc:title><dc:creator>${xml(this.autor)}</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${agora}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${agora}</dcterms:modified>
</cp:coreProperties>`);
    add('docProps/app.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Painel 21a GRE</Application></Properties>`);
    const nomes = this.abas.map((a, i) => a.filtro ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(a.nome.replace(/'/g, "''"))}'!${a.filtro.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>` : '').join('');
    add('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<bookViews><workbookView activeTab="0"/></bookViews>
<sheets>${this.abas.map((a, i) => `<sheet name="${xml(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
${nomes ? `<definedNames>${nomes}</definedNames>` : ''}
</workbook>`);
    add('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${this.abas.map((a, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);
    add('xl/styles.xml', ESTILOS);
    this.abas.forEach((a, i) => add(`xl/worksheets/sheet${i + 1}.xml`, a.xml));
    return zip(arquivos);
  }
}
