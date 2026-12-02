import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadTextFile } from './download';

/** What the browser was asked to save, as seen at the moment of the "click". */
interface Download {
  href: string;
  fileName: string;
  inPage: boolean;
}

let downloads: Download[];
let blobs: Map<string, Blob>;

beforeEach(() => {
  vi.useFakeTimers();
  downloads = [];
  blobs = new Map();
  // jsdom has neither object URLs nor downloads. These stand in for both.
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn((blob: Blob) => {
        const url = `blob:renewly/${blobs.size + 1}`;
        blobs.set(url, blob);
        return url;
      }),
      revokeObjectURL: vi.fn((url: string) => {
        blobs.delete(url);
      }),
    }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(
    this: HTMLAnchorElement,
  ) {
    downloads.push({ href: this.href, fileName: this.download, inPage: this.isConnected });
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('downloadTextFile', () => {
  it('hands the browser a file with the given name', () => {
    downloadTextFile('renewly-subscriptions.ics', 'BEGIN:VCALENDAR', 'text/calendar');

    expect(downloads).toEqual([
      { href: 'blob:renewly/1', fileName: 'renewly-subscriptions.ics', inPage: true },
    ]);
  });

  it('puts the text in the file, with its type', async () => {
    downloadTextFile('notes.txt', 'Größe: €5\r\nline two', 'text/plain;charset=utf-8');

    const blob = blobs.get('blob:renewly/1');
    expect(blob?.type).toBe('text/plain;charset=utf-8');
    expect(await blob?.text()).toBe('Größe: €5\r\nline two');
  });

  it('leaves nothing behind in the page', () => {
    const before = document.body.innerHTML;

    downloadTextFile('a.txt', 'a', 'text/plain');

    expect(document.body.innerHTML).toBe(before);
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it('keeps the file long enough for the browser to save it, then lets go of it', () => {
    downloadTextFile('a.txt', 'a', 'text/plain');

    vi.advanceTimersByTime(29_000);
    expect(blobs.has('blob:renewly/1')).toBe(true);

    vi.advanceTimersByTime(1_000);
    expect(blobs.has('blob:renewly/1')).toBe(false);
  });

  it('saves a second file without disturbing the first', () => {
    downloadTextFile('one.txt', '1', 'text/plain');
    downloadTextFile('two.txt', '2', 'text/plain');

    expect(downloads.map(({ fileName }) => fileName)).toEqual(['one.txt', 'two.txt']);
    expect([...blobs.keys()]).toEqual(['blob:renewly/1', 'blob:renewly/2']);
  });
});
