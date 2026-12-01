import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Theme } from '../lib/schemas';
import { DARK_QUERY, stubMatchMedia } from '../test/matchMedia';
import { useTheme } from './useTheme';

/** The theme the page is actually showing. */
const appliedTheme = () => document.documentElement.dataset.theme;

afterEach(() => {
  delete document.documentElement.dataset.theme;
});

describe('useTheme', () => {
  it('follows a device in dark mode by default', () => {
    stubMatchMedia({ [DARK_QUERY]: true });
    const { result } = renderHook(() => useTheme());

    expect(result.current).toBe('dark');
    expect(appliedTheme()).toBe('dark');
  });

  it('follows a device in light mode by default', () => {
    stubMatchMedia({ [DARK_QUERY]: false });
    const { result } = renderHook(() => useTheme());

    expect(result.current).toBe('light');
    expect(appliedTheme()).toBe('light');
  });

  it('switches straight away when the device changes', () => {
    const device = stubMatchMedia({ [DARK_QUERY]: false });
    const { result } = renderHook(() => useTheme('system'));

    act(() => device.set(DARK_QUERY, true));
    expect(result.current).toBe('dark');
    expect(appliedTheme()).toBe('dark');

    act(() => device.set(DARK_QUERY, false));
    expect(result.current).toBe('light');
    expect(appliedTheme()).toBe('light');
  });

  it('lets an explicit choice override the device', () => {
    const device = stubMatchMedia({ [DARK_QUERY]: true });
    const { result } = renderHook(() => useTheme('light'));
    expect(appliedTheme()).toBe('light');

    act(() => device.set(DARK_QUERY, false));
    act(() => device.set(DARK_QUERY, true));
    expect(result.current).toBe('light');
    expect(appliedTheme()).toBe('light');

    stubMatchMedia({ [DARK_QUERY]: false });
    expect(renderHook(() => useTheme('dark')).result.current).toBe('dark');
    expect(appliedTheme()).toBe('dark');
  });

  it('applies a new preference as soon as it changes', () => {
    stubMatchMedia({ [DARK_QUERY]: false });
    const { rerender } = renderHook(({ theme }: { theme: Theme }) => useTheme(theme), {
      initialProps: { theme: 'system' },
    });
    expect(appliedTheme()).toBe('light');

    rerender({ theme: 'dark' });
    expect(appliedTheme()).toBe('dark');

    rerender({ theme: 'system' });
    expect(appliedTheme()).toBe('light');
  });

  it('falls back to light where the device preference cannot be read', () => {
    expect(typeof window.matchMedia).toBe('undefined');
    const { result } = renderHook(() => useTheme());

    expect(result.current).toBe('light');
    expect(appliedTheme()).toBe('light');
  });
});
