/**
 * Integer helpers. Every value stays well below 2^53 so double arithmetic on
 * integers is exact; division results are truncated explicitly.
 */

/** Unit-vector scale used for collision normals. */
export const NORM = 4096;

export function idiv(a: number, b: number): number {
  return Math.trunc(a / b);
}

/** Exact floor(sqrt(n)) for 0 <= n < 2^52, independent of the platform's sqrt rounding. */
export function isqrt(n: number): number {
  if (n <= 0) return 0;
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Scales v by num/den with truncation. */
export function scale(v: number, num: number, den: number): number {
  return Math.trunc((v * num) / den);
}
