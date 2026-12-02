/** A step is one of these times a power of ten: 10, 20, 25, 50, 100, 200, 250, 500, ... */
const STEP_FACTORS = [1, 2, 2.5, 5, 10] as const;

/**
 * Round numbers to label the value axis of a chart with: evenly spaced, starting at 0 and
 * ending at the first one that is not below `max`. The step is 1, 2, 2.5 or 5 times a
 * power of ten, and the smallest of those that needs no more than `maxSteps` steps.
 *
 * Everything is in whole numbers (the charts count in cents), so the scale is exact:
 * `roundScale(24345)` is `[0, 5000, 10000, 15000, 20000, 25000]`. A `max` of 0 or less
 * gives `[0]`, a scale with nothing on it.
 *
 * Throws a RangeError unless `max` is a whole number and `maxSteps` a whole number, 1 or more.
 */
export function roundScale(max: number, maxSteps = 5): number[] {
  if (!Number.isInteger(max)) throw new RangeError('max must be a whole number');
  if (!Number.isInteger(maxSteps) || maxSteps < 1) {
    throw new RangeError('maxSteps must be a whole number, 1 or more');
  }
  if (max <= 0) return [0];

  const smallestStep = max / maxSteps;
  let magnitude = 1;
  while (magnitude * 10 <= smallestStep) magnitude *= 10;
  const step =
    STEP_FACTORS.map((factor) => factor * magnitude).find(
      (candidate) => Number.isInteger(candidate) && candidate >= smallestStep,
    ) ?? magnitude * 10;

  const scale: number[] = [];
  for (let value = 0; value < max + step; value += step) scale.push(value);
  return scale;
}
