/**
 * Money lives in the state as decimal currency units (12.34), but every sum is
 * performed in integer cents so long ledgers never pick up floating-point drift.
 */
export const toCents = (value: number): number =>
  Math.round((Number.isFinite(value) ? value : 0) * 100);

export const fromCents = (cents: number): number => cents / 100;

export const roundMoney = (value: number): number => fromCents(toCents(value));

/** Adds currency values exactly, returning a normal decimal amount. */
export const sumMoney = (values: number[]): number =>
  fromCents(values.reduce((total, value) => total + toCents(value), 0));

export const minMoney = (a: number, b: number): number => (toCents(a) <= toCents(b) ? a : b);

/** Proportions a value across weights without losing or inventing a cent. */
export function allocate(total: number, weights: number[]): number[] {
  const cents = toCents(total);
  const weightTotal = weights.reduce((sum, weight) => sum + Math.max(0, weight), 0);
  if (cents === 0 || weightTotal === 0) return weights.map(() => 0);
  const raw = weights.map((weight) => (cents * Math.max(0, weight)) / weightTotal);
  const floors = raw.map(Math.floor);
  let remainder = cents - floors.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (const entry of order) {
    if (remainder <= 0) break;
    floors[entry.index] += 1;
    remainder -= 1;
  }
  return floors.map(fromCents);
}
