import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { newId } from './ids';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newId', () => {
  it('returns a version 4 UUID that the subscription schema accepts', () => {
    const id = newId();
    expect(id).toMatch(UUID_V4);
    expect(z.uuid().safeParse(id).success).toBe(true);
  });

  it('returns a different id every time', () => {
    const ids = new Set(Array.from({ length: 500 }, () => newId()));
    expect(ids.size).toBe(500);
  });

  describe('where crypto.randomUUID does not exist (a page served over plain http)', () => {
    it('still returns valid, different version 4 UUIDs', () => {
      const realCrypto = globalThis.crypto;
      vi.stubGlobal('crypto', {
        getRandomValues: (array: Uint8Array<ArrayBuffer>) => realCrypto.getRandomValues(array),
      });
      expect(typeof crypto.randomUUID).toBe('undefined');

      const ids = Array.from({ length: 200 }, () => newId());
      for (const id of ids) {
        expect(id).toMatch(UUID_V4);
        expect(z.uuid().safeParse(id).success).toBe(true);
      }
      expect(new Set(ids).size).toBe(200);
    });

    it('sets the version and variant bits whatever the random bytes are', () => {
      for (const fill of [0x00, 0xff, 0x5a]) {
        vi.stubGlobal('crypto', {
          getRandomValues: (array: Uint8Array) => array.fill(fill),
        });
        expect(newId()).toMatch(UUID_V4);
      }
    });
  });
});
