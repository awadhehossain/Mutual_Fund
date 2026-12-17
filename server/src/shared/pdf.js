/**
 * Writes a small, valid PDF (A4, Helvetica) with no extra packages: titles, headings, paragraphs
 * and simple tables. Used for the SAMPLE campaign proposals and the portfolio report.
 * Text is encoded as WinAnsi, so use plain Latin text ("Tk", not the taka sign).
 */
const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 56;
const BODY_SIZE = 10.5;
const LINE = 15;

// Helvetica glyph widths (per 1000 em) for the characters that matter for alignment and wrapping.
const W = { ' ': 278, ',': 278, '.': 278, '-': 333, '(': 333, ')': 333, '%': 889, ':': 278, '/': 278, "'": 191, i: 222, l: 222, j: 222, t: 278, f: 278, r: 333, I: 278, m: 833, w: 722, M: 833, W: 944 };
const BOLD = { ' ': 278, ',': 278, '.': 278, '-': 333, i: 278, l: 278, t: 333, f: 333, r: 389, m: 889, w: 778, M: 833, W: 944 };
const textWidth = (s, size, bold = false) => [...String(s)].reduce((sum, ch) => sum + ((bold ? BOLD : W)[ch] ?? (/[A-Z]/.test(ch) ? 667 : 556)), 0) * (size / 1000);

const esc = (s) =>
  String(s)
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

function wrap(text, maxWidth, size) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(next, size) > maxWidth) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

function fit(s, width, size, bold) {
  let t = String(s ?? '');
  if (textWidth(t, size, bold) <= width) return t;
  while (t.length > 1 && textWidth(`${t}...`, size, bold) > width) t = t.slice(0, -1);
  return `${t}...`;
}

/**
 * blocks: { title } | { heading } | { text, size? } | { table: { columns: [{ label, width, align }], rows: [[...]] } } | { spacer }
 * footer: printed at the bottom of every page with the page number.
 */
function buildPdf(blocks, footer) {
  const pages = [];
  let ops = [];
  let y = PAGE_H - MARGIN;
  const usable = PAGE_W - MARGIN * 2;
  const newPage = () => {
    if (ops.length) pages.push(ops);
    ops = [];
    y = PAGE_H - MARGIN;
  };
  const textAt = (font, size, x, yy, s) => ops.push(`BT /${font} ${size} Tf ${x.toFixed(2)} ${yy.toFixed(2)} Td (${esc(s)}) Tj ET`);
  const rule = (yy, grey = 0.75) => ops.push(`${grey} G 0.5 w ${MARGIN} ${yy.toFixed(2)} m ${PAGE_W - MARGIN} ${yy.toFixed(2)} l S 0 G`);
  const need = (h) => {
    if (y - h < MARGIN + 30) newPage();
  };

  const drawRow = (columns, cells, size, bold) => {
    let x = MARGIN;
    columns.forEach((col, i) => {
      const w = col.width * usable;
      const s = fit(cells[i], w - 6, size, bold);
      const tx = col.align === 'right' ? x + w - 4 - textWidth(s, size, bold) : x;
      textAt(bold ? 'F2' : 'F1', size, tx, y, s);
      x += w;
    });
  };

  for (const b of blocks) {
    if (b.title) {
      need(40);
      for (const line of wrap(b.title, usable, 18)) {
        textAt('F2', 18, MARGIN, y, line);
        y -= 24;
      }
      y -= 6;
    } else if (b.heading) {
      need(34);
      y -= 6;
      textAt('F2', 12.5, MARGIN, y, b.heading);
      y -= 20;
    } else if (b.text !== undefined) {
      const size = b.size || BODY_SIZE;
      for (const line of wrap(b.text, usable, size)) {
        need(LINE);
        if (line) textAt('F1', size, MARGIN, y, line);
        y -= size + 4.5;
      }
      y -= 4;
    } else if (b.table) {
      const { columns, rows } = b.table;
      const size = 9;
      const header = () => {
        need(LINE * 2);
        drawRow(columns, columns.map((c) => c.label), size, true);
        y -= 5;
        rule(y + 1);
        y -= 11;
      };
      header();
      for (const row of rows) {
        if (y - 14 < MARGIN + 30) {
          newPage();
          header();
        }
        drawRow(columns, row, size, Boolean(row.bold));
        y -= 14;
      }
      y -= 6;
    } else if (b.spacer) {
      y -= b.spacer;
    }
  }
  newPage();

  const objects = [];
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  pages.forEach((pageOps, i) => {
    const foot = `BT /F1 8 Tf ${MARGIN} 32 Td (${esc(`${footer}   |   Page ${i + 1} of ${pages.length}`)}) Tj ET`;
    const stream = [...pageOps, foot].join('\n');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
    );
    objects.push(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
  });

  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

module.exports = { buildPdf, textWidth };
