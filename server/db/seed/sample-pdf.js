/**
 * Writes a small, valid PDF (A4, Helvetica) from headings and paragraphs, with no extra packages.
 * Used only for the SAMPLE campaign proposals. Text must be plain ASCII.
 */
const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 56;
const BODY_SIZE = 10.5;
const LINE = 15;
const CHARS_PER_LINE = 92; // rough fit for 10.5pt Helvetica in the text width

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

function wrap(text, width = CHARS_PER_LINE) {
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if ((line + ' ' + word).trim().length > width) {
        out.push(line);
        line = word;
      } else line = (line + ' ' + word).trim();
    }
    out.push(line);
  }
  return out;
}

/** blocks: [{ heading }, { text }, { title }] */
function buildPdf(blocks, footer) {
  const pages = [];
  let ops = [];
  let y = PAGE_H - MARGIN;
  const newPage = () => {
    if (ops.length) pages.push(ops);
    ops = [];
    y = PAGE_H - MARGIN;
  };
  const textAt = (font, size, x, yy, s) => ops.push(`BT /${font} ${size} Tf ${x} ${yy} Td (${esc(s)}) Tj ET`);
  const need = (h) => {
    if (y - h < MARGIN + 30) newPage();
  };

  for (const b of blocks) {
    if (b.title) {
      need(40);
      textAt('F2', 18, MARGIN, y, b.title);
      y -= 30;
    } else if (b.heading) {
      need(34);
      y -= 6;
      textAt('F2', 12.5, MARGIN, y, b.heading);
      y -= 20;
    } else if (b.text) {
      for (const line of wrap(b.text)) {
        need(LINE);
        if (line) textAt('F1', BODY_SIZE, MARGIN, y, line);
        y -= LINE;
      }
      y -= 4;
    }
  }
  newPage();

  // Objects: 1 catalog, 2 pages, 3 font, 4 bold font, then (page, contents) pairs.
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

module.exports = { buildPdf };
