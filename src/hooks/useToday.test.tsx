import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToday } from './useToday';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2025, 5, 15, 23, 58, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useToday', () => {
  it("returns today's date", () => {
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe('2025-06-15');
  });

  it('moves on to the next day when midnight passes while the app is open', () => {
    const { result } = renderHook(() => useToday());

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current).toBe('2025-06-15');

    act(() => {
      vi.advanceTimersByTime(2 * 60_000);
    });
    expect(result.current).toBe('2025-06-16');
  });

  it('catches up as soon as the tab is looked at again', () => {
    const { result } = renderHook(() => useToday());

    // The device slept through the night: time moved on, but no timer ran.
    vi.setSystemTime(new Date(2025, 5, 17, 8, 0, 0));
    expect(result.current).toBe('2025-06-15');

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe('2025-06-17');
  });

  it('catches up when the window gets the focus back', () => {
    const { result } = renderHook(() => useToday());

    vi.setSystemTime(new Date(2025, 5, 16, 0, 0, 1));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(result.current).toBe('2025-06-16');
  });

  it('does not re-render while the day stays the same', () => {
    let renders = 0;
    renderHook(() => {
      renders += 1;
      return useToday();
    });
    const rendersAtStart = renders;

    act(() => {
      vi.setSystemTime(new Date(2025, 5, 15, 23, 58, 30));
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(renders).toBe(rendersAtStart);
  });

  it('stops checking once the component is gone', () => {
    const { unmount } = renderHook(() => useToday());
    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
