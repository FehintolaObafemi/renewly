/**
 * A message handed from one screen to the next through the router's navigation state, such
 * as "Netflix added" after saving the form. That state can hold anything and lives on in
 * the browser's history, so it is always read through `noticeFromState`, which checks it.
 */

/** State for arriving on a screen with something to say. */
export function noticeState(notice: string): { notice: string } {
  return { notice };
}

/** The message a screen was opened with, or null when there is none. */
export function noticeFromState(state: unknown): string | null {
  if (typeof state !== 'object' || state === null) return null;
  const notice = (state as Record<string, unknown>).notice;
  return typeof notice === 'string' && notice !== '' ? notice : null;
}
