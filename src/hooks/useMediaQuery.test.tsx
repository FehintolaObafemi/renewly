import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { stubMatchMedia } from '../test/matchMedia';
import { useMediaQuery } from './useMediaQuery';

const WIDE = '(min-width: 768px)';
const PRINT = 'print';

describe('useMediaQuery', () => {
  it('reports whether the query matches right now', () => {
    stubMatchMedia({ [WIDE]: true });
    expect(renderHook(() => useMediaQuery(WIDE)).result.current).toBe(true);
    expect(renderHook(() => useMediaQuery(PRINT)).result.current).toBe(false);
  });

  it('updates when the device changes', () => {
    const media = stubMatchMedia({ [WIDE]: false });
    const { result } = renderHook(() => useMediaQuery(WIDE));
    expect(result.current).toBe(false);

    act(() => media.set(WIDE, true));
    expect(result.current).toBe(true);

    act(() => media.set(WIDE, false));
    expect(result.current).toBe(false);
  });

  it('follows the new query when the query changes', () => {
    const media = stubMatchMedia({ [WIDE]: true, [PRINT]: false });
    const { result, rerender } = renderHook(({ query }) => useMediaQuery(query), {
      initialProps: { query: WIDE },
    });
    expect(result.current).toBe(true);

    rerender({ query: PRINT });
    expect(result.current).toBe(false);
    expect(media.listenerCount(WIDE)).toBe(0);
    expect(media.listenerCount(PRINT)).toBe(1);
  });

  it('stops listening once it is no longer used', () => {
    const media = stubMatchMedia({ [WIDE]: true });
    const { unmount } = renderHook(() => useMediaQuery(WIDE));
    expect(media.listenerCount(WIDE)).toBe(1);

    unmount();
    expect(media.listenerCount(WIDE)).toBe(0);
  });

  it('reports false where matchMedia does not exist', () => {
    expect(typeof window.matchMedia).toBe('undefined');
    expect(renderHook(() => useMediaQuery(WIDE)).result.current).toBe(false);
  });
});
