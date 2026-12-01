import { describe, expect, it } from 'vitest';
import { STATUS_LABELS, USAGE_LABELS, USAGE_RATINGS } from './labels';
import { STATUSES } from './schemas';

describe('STATUS_LABELS', () => {
  it('names every status', () => {
    expect(STATUSES.map((status) => STATUS_LABELS[status])).toEqual([
      'Active',
      'Paused',
      'Cancelled',
    ]);
  });
});

describe('USAGE_LABELS', () => {
  it('describes every rating from 1 to 5, from least to most', () => {
    expect(USAGE_RATINGS).toEqual([1, 2, 3, 4, 5]);
    expect(USAGE_RATINGS.map((rating) => USAGE_LABELS[rating])).toEqual([
      'Never',
      'Rarely',
      'Sometimes',
      'Often',
      'All the time',
    ]);
  });
});
