import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDocumentTitle } from './useDocumentTitle';

describe('useDocumentTitle', () => {
  it('puts the screen name before the app name', () => {
    renderHook(() => useDocumentTitle('Calendar'));
    expect(document.title).toBe('Calendar · Renewly');
  });

  it('follows the title when it changes', () => {
    const { rerender } = renderHook(({ title }) => useDocumentTitle(title), {
      initialProps: { title: 'Add subscription' },
    });
    rerender({ title: 'Edit subscription' });
    expect(document.title).toBe('Edit subscription · Renewly');
  });

  it('goes back to the app name when the screen is left', () => {
    const { unmount } = renderHook(() => useDocumentTitle('Settings'));
    unmount();
    expect(document.title).toBe('Renewly');
  });
});
