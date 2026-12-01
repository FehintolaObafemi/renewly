import { vi } from 'vitest';

export const DARK_QUERY = '(prefers-color-scheme: dark)';

export interface FakeMatchMedia {
  /** Changes whether `query` matches and tells everyone listening, as a real device would. */
  set(query: string, matches: boolean): void;
  /** How many "change" listeners are currently attached for `query`. */
  listenerCount(query: string): number;
}

/**
 * jsdom has no `window.matchMedia`. This installs a controllable one for the current test;
 * `unstubGlobals` in the Vitest config removes it again afterwards.
 */
export function stubMatchMedia(initial: Record<string, boolean> = {}): FakeMatchMedia {
  const state = new Map(Object.entries(initial));
  const listeners = new Map<string, Set<() => void>>();

  const listenersFor = (query: string): Set<() => void> => {
    const existing = listeners.get(query);
    if (existing) return existing;
    const created = new Set<() => void>();
    listeners.set(query, created);
    return created;
  };

  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      return state.get(query) ?? false;
    },
    addEventListener(_type: 'change', listener: () => void) {
      listenersFor(query).add(listener);
    },
    removeEventListener(_type: 'change', listener: () => void) {
      listenersFor(query).delete(listener);
    },
  }));

  return {
    set(query, matches) {
      state.set(query, matches);
      listenersFor(query).forEach((listener) => listener());
    },
    listenerCount(query) {
      return listenersFor(query).size;
    },
  };
}
