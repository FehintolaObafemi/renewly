import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { stubNotifications } from '../test/notifications';
import { useNotifications } from './useNotifications';

describe('useNotifications', () => {
  it('reports that the browser has no notifications', () => {
    const { result } = renderHook(() => useNotifications());
    expect(result.current.status).toBe('unsupported');
  });

  it.each(['default', 'granted', 'denied'] as const)(
    'reports "%s" as the browser does',
    (state) => {
      stubNotifications(state);
      const { result } = renderHook(() => useNotifications());
      expect(result.current.status).toBe(state);
    },
  );

  it('asks for permission and reports the answer', async () => {
    const browser = stubNotifications('default', { answer: 'granted' });
    const { result } = renderHook(() => useNotifications());

    let answer: unknown;
    await act(async () => {
      answer = await result.current.request();
    });

    expect(answer).toBe('granted');
    expect(result.current.status).toBe('granted');
    expect(browser.requests).toBe(1);
  });

  it('never asks until it is told to', () => {
    const browser = stubNotifications('default', { answer: 'granted' });
    renderHook(() => useNotifications());
    expect(browser.requests).toBe(0);
  });

  it.each([
    ['the tab is looked at again', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['the window gets the focus back', () => window.dispatchEvent(new Event('focus'))],
  ])('notices a change made in the browser’s settings when %s', async (_label, comeBack) => {
    const browser = stubNotifications('default');
    const { result } = renderHook(() => useNotifications());

    browser.setPermission('granted');
    expect(result.current.status).toBe('default');
    act(() => {
      comeBack();
    });

    await waitFor(() => expect(result.current.status).toBe('granted'));
  });

  it('hands out the same object while nothing changes, so that nothing re-renders for it', () => {
    stubNotifications('default');
    const { result, rerender } = renderHook(() => useNotifications());
    const first = result.current;

    rerender();
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(result.current).toBe(first);
  });

  it('stops listening once the component is gone', () => {
    const browser = stubNotifications('default');
    const removed = vi.spyOn(window, 'removeEventListener');
    const removedFromDocument = vi.spyOn(document, 'removeEventListener');
    const { result, unmount } = renderHook(() => useNotifications());

    unmount();
    browser.setPermission('granted');
    window.dispatchEvent(new Event('focus'));

    expect(removed).toHaveBeenCalledWith('focus', expect.any(Function));
    expect(removedFromDocument).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(result.current.status).toBe('default');
  });
});
