import { describe, expect, it } from "vitest";
import { allocate, fromCents, roundMoney, sumMoney, toCents } from "./money";

describe("money", () => {
  it("rounds to whole cents", () => {
    expect(roundMoney(12.345)).toBe(12.35);
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(toCents(12.345)).toBe(1235);
  });

  it("adds long ledgers without float drift", () => {
    const values = Array.from({ length: 1000 }, () => 0.07);
    expect(sumMoney(values)).toBe(70);
    expect(fromCents(toCents(0.07) * 1000)).toBe(70);
  });

  it("splits a value without losing or inventing cents", () => {
    const parts = allocate(10, [1, 1, 1]);
    expect(parts).toEqual([3.34, 3.33, 3.33]);
    expect(sumMoney(parts)).toBe(10);
  });

  it("handles zero and empty weights", () => {
    expect(allocate(0, [1, 2])).toEqual([0, 0]);
    expect(allocate(5, [0, 0])).toEqual([0, 0]);
  });
});
