import { describe, expect, it } from 'vitest';
import { CYCLE_LABELS, describeCycle } from './cycles';
import { CYCLES } from './schemas';

describe('CYCLE_LABELS', () => {
  it('names every cycle', () => {
    expect(Object.keys(CYCLE_LABELS)).toEqual([...CYCLES]);
    expect(CYCLES.map((cycle) => CYCLE_LABELS[cycle])).toEqual([
      'Weekly',
      'Monthly',
      'Quarterly',
      'Yearly',
      'Custom',
    ]);
  });
});

describe('describeCycle', () => {
  it.each([
    ['weekly', '/ week'],
    ['monthly', '/ month'],
    ['quarterly', '/ quarter'],
    ['yearly', '/ year'],
  ] as const)('writes %s as "%s"', (cycle, text) => {
    expect(describeCycle(cycle)).toBe(text);
  });

  it.each([
    [28, 'every 28 days'],
    [2, 'every 2 days'],
    [1, 'every day'],
    [365, 'every 365 days'],
  ])('writes a custom cycle of %i days as "%s"', (intervalDays, text) => {
    expect(describeCycle('custom', intervalDays)).toBe(text);
  });

  it('ignores the interval on other cycles', () => {
    expect(describeCycle('monthly', 28)).toBe('/ month');
  });

  it('still says something for a custom cycle that has lost its interval', () => {
    expect(describeCycle('custom')).toBe('on a custom schedule');
  });
});
