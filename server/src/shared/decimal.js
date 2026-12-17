/**
 * Exact decimal arithmetic for money and units, using BigInt "scaled integers".
 * A value with scale 6 is stored as value × 10^6, so "12.5" at scale 6 is 12500000n.
 * Rounding is HALF_EVEN (banker's rounding), as the project brief asks for units.
 * No floating point is used anywhere in these functions.
 */
const TEN = 10n;
const pow10 = (n) => TEN ** BigInt(n);

/** "1234.5" -> 123450n at scale 2. Throws on anything that isn't a plain decimal number. */
function parse(str, scale) {
  const s = String(str).trim();
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`Not a decimal number: "${str}"`);
  const [, sign, int, frac = ''] = m;
  let digits = BigInt(int) * pow10(scale);
  if (frac.length <= scale) digits += BigInt(frac.padEnd(scale, '0') || '0');
  else digits += divRound(BigInt(frac), pow10(frac.length - scale)); // extra digits: round half-even
  return sign ? -digits : digits;
}

/** 123450n at scale 2 -> "1234.50". */
function format(scaled, scale) {
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  const p = pow10(scale);
  const int = abs / p;
  const frac = (abs % p).toString().padStart(scale, '0');
  return `${neg ? '-' : ''}${int}${scale ? `.${frac}` : ''}`;
}

/** Integer division of a by b (b > 0), rounded HALF_EVEN. */
function divRound(a, b) {
  if (b <= 0n) throw new Error('Divisor must be positive');
  const neg = a < 0n;
  const n = neg ? -a : a;
  let q = n / b;
  const r = n % b;
  const twice = r * 2n;
  if (twice > b || (twice === b && q % 2n === 1n)) q += 1n;
  return neg ? -q : q;
}

/** Changes the scale of a scaled value, rounding HALF_EVEN when digits are dropped. */
function rescale(scaled, from, to) {
  if (to >= from) return scaled * pow10(to - from);
  return divRound(scaled, pow10(from - to));
}

/** a × b, each with its own scale, result at resultScale (HALF_EVEN). */
function mul(a, aScale, b, bScale, resultScale) {
  return rescale(a * b, aScale + bScale, resultScale);
}

/** a ÷ b, each with its own scale, result at resultScale (HALF_EVEN). */
function div(a, aScale, b, bScale, resultScale) {
  if (b === 0n) throw new Error('Division by zero');
  // a/10^as ÷ b/10^bs = (a × 10^(bs + rs - as)) / b, at scale rs
  const shift = bScale + resultScale - aScale;
  const num = shift >= 0 ? a * pow10(shift) : a;
  const den = shift >= 0 ? b : b * pow10(-shift);
  return divRound(num, den);
}

// Scales used across the portfolio.
const MONEY = 2;
const UNITS = 6;
const NAV = 4;

/** units = amount / NAV, scale 6, HALF_EVEN. Strings in, string out. */
function unitsFor(amountBdt, navValue) {
  return format(div(parse(amountBdt, MONEY), MONEY, parse(navValue, NAV), NAV, UNITS), UNITS);
}

/** value = units × NAV, scale 2, HALF_EVEN. Strings in, string out. */
function valueOf(units, navValue) {
  return format(mul(parse(units, UNITS), UNITS, parse(navValue, NAV), NAV, MONEY), MONEY);
}

/**
 * Cost removed when withdrawing `units` out of `heldUnits` with remaining cost `costBdt`
 * (average cost). Withdrawing everything removes all the cost, so nothing is left over by rounding.
 */
function costRemoved(units, heldUnits, costBdt) {
  const u = parse(units, UNITS);
  const h = parse(heldUnits, UNITS);
  const c = parse(costBdt, MONEY);
  if (u === h) return format(c, MONEY);
  return format(divRound(c * u, h), MONEY);
}

const add = (a, b, scale) => format(parse(a, scale) + parse(b, scale), scale);
const sub = (a, b, scale) => format(parse(a, scale) - parse(b, scale), scale);
const cmp = (a, b, scale) => {
  const x = parse(a, scale);
  const y = parse(b, scale);
  return x < y ? -1 : x > y ? 1 : 0;
};

module.exports = { parse, format, divRound, rescale, mul, div, unitsFor, valueOf, costRemoved, add, sub, cmp, MONEY, UNITS, NAV };
