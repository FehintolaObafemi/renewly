import { vi } from 'vitest';

/**
 * Time zones that stress calendar maths: both sides of UTC, the two extreme offsets, a
 * half-hour daylight-saving shift, and zones whose clocks skip midnight when summer time
 * starts. Each comes with its UTC offset on 15 January 2025, in the minutes-west form that
 * `Date.prototype.getTimezoneOffset` reports, so tests can prove the switch worked.
 */
export const TIME_ZONES = [
  ['UTC', 0],
  ['America/Los_Angeles', 480],
  ['Asia/Kolkata', -330],
  ['Pacific/Kiritimati', -840],
  ['Pacific/Pago_Pago', 660],
  ['Australia/Lord_Howe', -660],
  ['Africa/Cairo', -120],
  ['America/Santiago', 180],
] as const;

/** Switches the process time zone until the current test ends (see `unstubEnvs`). */
export function setTimeZone(timeZone: string): void {
  vi.stubEnv('TZ', timeZone);
}

/** The offset the runtime is really using, to compare against `TIME_ZONES`. */
export function januaryOffsetMinutes(): number {
  return new Date(2025, 0, 15, 12).getTimezoneOffset();
}
