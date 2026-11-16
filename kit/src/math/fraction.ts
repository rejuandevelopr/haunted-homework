/**
 * Fraction math for the kit.
 *
 * Every answer comparison in the kit goes through this module so that
 * "1/2", "2/4", "0.5" and "0 2/4" all mean the same thing.
 *
 * Nothing here throws on bad input. Parsing returns `null` for anything that is
 * not a number, has a zero denominator, or is too large to represent exactly
 * (numerator and denominator must stay within `Number.MAX_SAFE_INTEGER`).
 */

/** A reduced fraction. `den` is always at least 1 and the sign lives on `num`. */
export interface Fraction {
  /** Numerator, may be negative or zero. */
  readonly num: number;
  /** Denominator, always a positive safe integer. */
  readonly den: number;
}

/** Longest run of digits accepted in any one part of an input string. */
const MAX_DIGITS = 15;

const INTEGER_RE = /^(\d+)$/;
const DECIMAL_RE = /^(\d*)\.(\d+)$/;
const FRACTION_RE = /^(\d+)\s*\/\s*(\d+)$/;
const MIXED_RE = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/;

const SAFE_MAX = BigInt(Number.MAX_SAFE_INTEGER);

function bigAbs(n: bigint): bigint {
  return n < 0n ? -n : n;
}

function bigGcd(a: bigint, b: bigint): bigint {
  let x = bigAbs(a);
  let y = bigAbs(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/** Reduce a bigint ratio and convert to a `Fraction`, or null if it does not fit. */
function fromBig(num: bigint, den: bigint): Fraction | null {
  if (den === 0n) return null;
  let n = num;
  let d = den;
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = bigGcd(n, d);
  if (g > 1n) {
    n /= g;
    d /= g;
  }
  if (bigAbs(n) > SAFE_MAX || d > SAFE_MAX) return null;
  // Number(0n) is +0, so there is no negative zero.
  return { num: Number(n), den: Number(d) };
}

function tooLong(...digits: string[]): boolean {
  return digits.some((d) => d.length > MAX_DIGITS);
}

/**
 * Parse an integer, decimal, fraction or mixed number into a reduced fraction.
 *
 * Accepted forms (surrounding and inner whitespace is tolerated, a leading
 * `+` or `-` applies to the whole value): `"3"`, `"-2"`, `"0.75"`, `".5"`,
 * `"3/4"`, `"6 / 8"`, `"1 1/2"`, `"-1 1/2"`.
 *
 * @param input Text to parse.
 * @returns The reduced fraction, or `null` when the text is not a valid,
 *   exactly representable number (including a zero denominator).
 */
export function parseFraction(input: string): Fraction | null {
  if (typeof input !== 'string') return null;
  let text = input.trim();
  let negative = false;
  if (text.startsWith('-') || text.startsWith('+')) {
    negative = text.startsWith('-');
    text = text.slice(1).trimStart();
  }
  if (text.length === 0) return null;

  let num: bigint;
  let den: bigint;

  let m = INTEGER_RE.exec(text);
  if (m) {
    const whole = m[1] ?? '';
    if (tooLong(whole)) return null;
    num = BigInt(whole);
    den = 1n;
  } else if ((m = DECIMAL_RE.exec(text))) {
    const intPart = m[1] ?? '';
    const fracPart = m[2] ?? '';
    if (tooLong(intPart, fracPart)) return null;
    num = BigInt(intPart + fracPart);
    den = 10n ** BigInt(fracPart.length);
  } else if ((m = FRACTION_RE.exec(text))) {
    const n = m[1] ?? '';
    const d = m[2] ?? '';
    if (tooLong(n, d)) return null;
    num = BigInt(n);
    den = BigInt(d);
  } else if ((m = MIXED_RE.exec(text))) {
    const w = m[1] ?? '';
    const n = m[2] ?? '';
    const d = m[3] ?? '';
    if (tooLong(w, n, d)) return null;
    den = BigInt(d);
    num = BigInt(w) * den + BigInt(n);
  } else {
    return null;
  }

  if (den === 0n) return null;
  return fromBig(negative ? -num : num, den);
}

/**
 * Build a reduced fraction from a numerator and denominator.
 *
 * @param num Numerator, must be a safe integer.
 * @param den Denominator, must be a non-zero safe integer.
 * @returns The reduced fraction (sign moved to the numerator), or `null` for
 *   non-integers, unsafe integers or a zero denominator.
 */
export function makeFraction(num: number, den: number): Fraction | null {
  if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den)) return null;
  return fromBig(BigInt(num), BigInt(den));
}

/**
 * Format a fraction in its canonical text form: `"3/4"`, `"-3/4"` or `"2"`.
 *
 * @param f The fraction to format.
 * @returns Canonical text that `parseFraction` reads back to the same value.
 */
export function fractionToString(f: Fraction): string {
  return f.den === 1 ? String(f.num) : `${f.num}/${f.den}`;
}

/**
 * Convert a fraction to a floating point number (may lose precision).
 *
 * @param f The fraction to convert.
 * @returns `num / den`.
 */
export function fractionToNumber(f: Fraction): number {
  return f.num / f.den;
}

/**
 * Normalise a number written as text to its canonical reduced form.
 *
 * `"2/4"`, `"0.5"`, `" 0 2/4 "` and `"1/2"` all become `"1/2"`. Running the
 * result through `normalise` again returns it unchanged.
 *
 * @param input Text to normalise.
 * @returns Canonical text, or `null` when the input does not parse.
 */
export function normalise(input: string): string | null {
  const f = parseFraction(input);
  return f === null ? null : fractionToString(f);
}

/**
 * Compare two values for numeric equality across notations.
 *
 * Text inputs are parsed first. If either side does not parse the result is
 * `false`.
 *
 * @param a First value, as text or an already parsed fraction.
 * @param b Second value, as text or an already parsed fraction.
 * @returns `true` when both are valid and represent the same number.
 */
export function fractionEquals(a: string | Fraction, b: string | Fraction): boolean {
  const fa = typeof a === 'string' ? parseFraction(a) : reduceExisting(a);
  const fb = typeof b === 'string' ? parseFraction(b) : reduceExisting(b);
  if (fa === null || fb === null) return false;
  return fa.num === fb.num && fa.den === fb.den;
}

/** Re-reduce a caller supplied fraction so unreduced objects still compare correctly. */
function reduceExisting(f: Fraction): Fraction | null {
  return makeFraction(f.num, f.den);
}
