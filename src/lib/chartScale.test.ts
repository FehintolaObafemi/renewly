import { describe, expect, it } from 'vitest';
import { roundScale } from './chartScale';

describe('roundScale', () => {
  it.each([
    [24345, [0, 5000, 10000, 15000, 20000, 25000]],
    [33987, [0, 10000, 20000, 30000, 40000]],
    [8447, [0, 2000, 4000, 6000, 8000, 10000]],
    [11000, [0, 2500, 5000, 7500, 10000, 12500]],
    [1799, [0, 500, 1000, 1500, 2000]],
    [100, [0, 20, 40, 60, 80, 100]],
    [101, [0, 25, 50, 75, 100, 125]],
    [99, [0, 20, 40, 60, 80, 100]],
    [12, [0, 5, 10, 15]],
    [11, [0, 5, 10, 15]],
    [10, [0, 2, 4, 6, 8, 10]],
    [7, [0, 2, 4, 6, 8]],
    [5, [0, 1, 2, 3, 4, 5]],
    [1, [0, 1]],
    [
      99_999_999_999,
      [0, 20_000_000_000, 40_000_000_000, 60_000_000_000, 80_000_000_000, 100_000_000_000],
    ],
  ])('covers %i with round steps', (max, scale) => {
    expect(roundScale(max)).toEqual(scale);
  });

  it('ends exactly on the largest value when that is a round number already', () => {
    expect(roundScale(25000).at(-1)).toBe(25000);
    expect(roundScale(50000)).toEqual([0, 10000, 20000, 30000, 40000, 50000]);
    expect(roundScale(1000)).toEqual([0, 200, 400, 600, 800, 1000]);
  });

  it('never takes more steps than it is allowed', () => {
    expect(roundScale(24345, 3)).toEqual([0, 10000, 20000, 30000]);
    expect(roundScale(24345, 10)).toEqual([
      0, 2500, 5000, 7500, 10000, 12500, 15000, 17500, 20000, 22500, 25000,
    ]);
    expect(roundScale(24345, 1)).toEqual([0, 25000]);
    expect(roundScale(25001, 1)).toEqual([0, 50000]);
  });

  it('always starts at 0, covers the largest value, and keeps to whole, even steps', () => {
    const values = [...Array(3000).keys()].map((n) => n + 1);
    for (let max = 3001; max < 5_000_000; max = Math.ceil(max * 1.07)) values.push(max);
    for (const max of values) {
      const scale = roundScale(max);
      const step = scale[1] ?? 0;
      const top = scale.at(-1) ?? 0;

      expect(scale[0]).toBe(0);
      expect(top).toBeGreaterThanOrEqual(max);
      expect(top - step).toBeLessThan(max);
      expect(scale.length).toBeGreaterThanOrEqual(2);
      expect(scale.length).toBeLessThanOrEqual(6);
      expect(Number.isInteger(step) && step > 0).toBe(true);
      scale.forEach((value, index) => expect(value).toBe(index * step));
      // A step is 1, 2, 2.5 or 5 times a power of ten.
      expect(String(step)).toMatch(/^(1|2|25|5)0*$/);
    }
  });

  it('is a scale with nothing on it when there is nothing to show', () => {
    expect(roundScale(0)).toEqual([0]);
    expect(roundScale(-500)).toEqual([0]);
  });

  it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'throws a RangeError when the largest value is %s',
    (max) => {
      expect(() => roundScale(max)).toThrow(RangeError);
    },
  );

  it.each([0, -1, 2.5, Number.NaN])('throws a RangeError when maxSteps is %s', (maxSteps) => {
    expect(() => roundScale(100, maxSteps)).toThrow(RangeError);
  });
});
