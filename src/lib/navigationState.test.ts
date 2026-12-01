import { describe, expect, it } from 'vitest';
import { noticeFromState, noticeState } from './navigationState';

describe('a notice carried to the next screen', () => {
  it('round-trips a message', () => {
    expect(noticeFromState(noticeState('Netflix added'))).toBe('Netflix added');
  });

  it.each([null, undefined, 'text', 42, [], {}, { notice: 42 }, { notice: '' }, { other: 'x' }])(
    'is null for the unexpected state %j',
    (state) => {
      expect(noticeFromState(state)).toBeNull();
    },
  );

  it('ignores anything else stored alongside it', () => {
    expect(noticeFromState({ notice: 'Saved', extra: true })).toBe('Saved');
  });
});
