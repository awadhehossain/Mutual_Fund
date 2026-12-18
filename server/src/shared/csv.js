/**
 * A cell for CSV: quoted, and a leading = + - @ (or tab / CR) is neutralised with a quote so a
 * spreadsheet never runs it as a formula. A plain number such as -120.50 is left as it is.
 */
function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const csvRow = (cells) => cells.map(csvCell).join(',');

/** UTF-8 with a byte-order mark and CRLF line ends, so Excel opens it correctly. */
const csvDocument = (lines) => `\uFEFF${lines.join('\r\n')}\r\n`;

module.exports = { csvCell, csvRow, csvDocument };
