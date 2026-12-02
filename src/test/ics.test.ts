import { describe, expect, it } from 'vitest';
import {
  blocks,
  dateValue,
  durationSeconds,
  expandRecurrence,
  hasProperty,
  parseIcs,
  property,
  ruleParts,
  text,
} from './ics';

/**
 * The tests of the export lean on this reader, so the reader is checked first: against the
 * examples that RFC 5545 itself gives (section 3.8.5.3), and against files that break the
 * format, which it has to refuse.
 */

const file = (...lines: string[]) => lines.map((line) => `${line}\r\n`).join('');

describe('parseIcs', () => {
  const calendar = parseIcs(
    file(
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:one@example',
      'DTSTART;VALUE=DATE:20250619',
      'SUMMARY:Rent\\, water\\; and a very long description that goes on past the en',
      ' d of the line\\nSecond line with a back\\\\slash',
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ),
  );

  it('reads blocks inside blocks', () => {
    expect(calendar.name).toBe('VCALENDAR');
    const [event, ...others] = blocks(calendar, 'VEVENT');
    expect(others).toEqual([]);
    expect(event && blocks(event, 'VALARM')).toHaveLength(1);
  });

  it('reads a property with its parameters', () => {
    const [event] = blocks(calendar, 'VEVENT');
    if (!event) throw new Error('No event');
    expect(property(event, 'DTSTART')).toEqual({
      name: 'DTSTART',
      params: { VALUE: 'DATE' },
      value: '20250619',
    });
    expect(dateValue(event, 'DTSTART')).toBe('2025-06-19');
    expect(hasProperty(event, 'UID')).toBe(true);
    expect(hasProperty(event, 'URL')).toBe(false);
  });

  it('joins a folded line and undoes the escapes', () => {
    const [event] = blocks(calendar, 'VEVENT');
    if (!event) throw new Error('No event');
    expect(text(event, 'SUMMARY')).toBe(
      'Rent, water; and a very long description that goes on past the end of the line\nSecond line with a back\\slash',
    );
  });

  it('keeps a colon in a value', () => {
    const withUrl = parseIcs(
      file('BEGIN:VCALENDAR', 'URL:https://example.com/a?b=c;d', 'END:VCALENDAR'),
    );
    expect(property(withUrl, 'URL').value).toBe('https://example.com/a?b=c;d');
  });

  it.each([
    ['a file that ends without CR LF', 'BEGIN:VCALENDAR\r\nEND:VCALENDAR'],
    ['bare line feeds', 'BEGIN:VCALENDAR\nEND:VCALENDAR\n'],
    ['a line feed inside a line', 'BEGIN:VCALENDAR\r\nSUMMARY:a\nb\r\nEND:VCALENDAR\r\n'],
    ['a line over 75 bytes', file('BEGIN:VCALENDAR', `SUMMARY:${'x'.repeat(68)}`, 'END:VCALENDAR')],
    [
      'a line over 75 bytes that is under 75 characters',
      file('BEGIN:VCALENDAR', `SUMMARY:${'é'.repeat(34)}`, 'END:VCALENDAR'),
    ],
    ['an empty line', file('BEGIN:VCALENDAR', '', 'END:VCALENDAR')],
    ['a line without a colon', file('BEGIN:VCALENDAR', 'VERSION 2.0', 'END:VCALENDAR')],
    ['a block that is never closed', file('BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'END:VCALENDAR')],
    ['a block closed twice', file('BEGIN:VCALENDAR', 'END:VCALENDAR', 'END:VCALENDAR')],
    ['a missing END', file('BEGIN:VCALENDAR', 'VERSION:2.0')],
    ['a property outside every block', file('VERSION:2.0', 'BEGIN:VCALENDAR', 'END:VCALENDAR')],
    ['two calendars', file('BEGIN:VCALENDAR', 'END:VCALENDAR', 'BEGIN:VCALENDAR', 'END:VCALENDAR')],
    ['an event on its own', file('BEGIN:VEVENT', 'END:VEVENT')],
    ['a continuation with nothing to continue', file(' BEGIN:VCALENDAR', 'END:VCALENDAR')],
    [
      'an emoji cut in half by folding',
      `BEGIN:VCALENDAR\r\nSUMMARY:${'\u{1F3AC}'.slice(0, 1)}\r\n ${'\u{1F3AC}'.slice(1)}\r\nEND:VCALENDAR\r\n`,
    ],
  ])('refuses %s', (_label, broken) => {
    expect(() => parseIcs(broken)).toThrow();
  });

  it('accepts a line of exactly 75 bytes', () => {
    const line = `SUMMARY:${'x'.repeat(67)}`;
    expect(new TextEncoder().encode(line)).toHaveLength(75);
    expect(() => parseIcs(file('BEGIN:VCALENDAR', line, 'END:VCALENDAR'))).not.toThrow();
  });

  it('complains about a property that is missing or there twice', () => {
    const twice = parseIcs(file('BEGIN:VCALENDAR', 'UID:a', 'UID:b', 'END:VCALENDAR'));
    expect(() => property(twice, 'UID')).toThrow(/found 2/);
    expect(() => property(twice, 'SUMMARY')).toThrow(/found 0/);
  });

  it('refuses a date that is not written as a date', () => {
    const timed = parseIcs(file('BEGIN:VCALENDAR', 'DTSTART:20250619T090000Z', 'END:VCALENDAR'));
    expect(() => dateValue(timed, 'DTSTART')).toThrow(/not a calendar date/);
  });
});

describe('durationSeconds', () => {
  it.each([
    ['-P3D', -3 * 86_400],
    ['-P2DT15H', -(2 * 86_400 + 15 * 3_600)],
    ['-PT15H', -15 * 3_600],
    ['PT9H', 9 * 3_600],
    ['+PT9H', 9 * 3_600],
    ['PT0S', 0],
    ['-PT15M', -900],
    ['P1W', 604_800],
    ['P15DT5H0M20S', 15 * 86_400 + 5 * 3_600 + 20],
  ])('reads %s', (value, seconds) => {
    expect(durationSeconds(value)).toBe(seconds);
  });

  it.each(['', 'P', 'PT', '-P', '3D', 'P3', 'PT15', '-P2D15H', 'P1.5D'])(
    'refuses "%s"',
    (value) => {
      expect(() => durationSeconds(value)).toThrow(/Not a duration/);
    },
  );
});

describe('ruleParts', () => {
  it('splits a rule into its parts', () => {
    expect(ruleParts('FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=28,29,30;BYSETPOS=-1')).toEqual({
      FREQ: 'MONTHLY',
      INTERVAL: '3',
      BYMONTHDAY: '28,29,30',
      BYSETPOS: '-1',
    });
  });

  it.each(['FREQ', 'FREQ=', '=MONTHLY', 'FREQ=MONTHLY;', 'FREQ=MONTHLY;FREQ=YEARLY', 'A=B=C'])(
    'refuses "%s"',
    (rule) => {
      expect(() => ruleParts(rule)).toThrow();
    },
  );
});

describe('expandRecurrence, against the examples in RFC 5545', () => {
  it('every other day', () => {
    // "Every other day - forever", from 2 September 1997.
    expect(expandRecurrence('FREQ=DAILY;INTERVAL=2', '1997-09-02', 5)).toEqual([
      '1997-09-02',
      '1997-09-04',
      '1997-09-06',
      '1997-09-08',
      '1997-09-10',
    ]);
  });

  it('every 10 days', () => {
    // "Every 10 days, 5 occurrences".
    expect(expandRecurrence('FREQ=DAILY;INTERVAL=10', '1997-09-02', 5)).toEqual([
      '1997-09-02',
      '1997-09-12',
      '1997-09-22',
      '1997-10-02',
      '1997-10-12',
    ]);
  });

  it('weekly', () => {
    // "Weekly for 10 occurrences".
    expect(expandRecurrence('FREQ=WEEKLY', '1997-09-02', 10)).toEqual([
      '1997-09-02',
      '1997-09-09',
      '1997-09-16',
      '1997-09-23',
      '1997-09-30',
      '1997-10-07',
      '1997-10-14',
      '1997-10-21',
      '1997-10-28',
      '1997-11-04',
    ]);
  });

  it('every other week', () => {
    expect(expandRecurrence('FREQ=WEEKLY;INTERVAL=2', '1997-09-02', 4)).toEqual([
      '1997-09-02',
      '1997-09-16',
      '1997-09-30',
      '1997-10-14',
    ]);
  });

  it('the third-to-last day of the month', () => {
    // "Monthly on the third-to-the-last day of the month, forever".
    expect(expandRecurrence('FREQ=MONTHLY;BYMONTHDAY=-3', '1997-09-28', 6)).toEqual([
      '1997-09-28',
      '1997-10-29',
      '1997-11-28',
      '1997-12-29',
      '1998-01-29',
      '1998-02-26',
    ]);
  });

  it('the 2nd and the 15th of the month', () => {
    // "Monthly on the 2nd and 15th of the month for 10 occurrences".
    expect(expandRecurrence('FREQ=MONTHLY;BYMONTHDAY=2,15', '1997-09-02', 10)).toEqual([
      '1997-09-02',
      '1997-09-15',
      '1997-10-02',
      '1997-10-15',
      '1997-11-02',
      '1997-11-15',
      '1997-12-02',
      '1997-12-15',
      '1998-01-02',
      '1998-01-15',
    ]);
  });

  it('the first and the last day of the month', () => {
    // "Monthly on the first and last day of the month for 10 occurrences".
    expect(expandRecurrence('FREQ=MONTHLY;BYMONTHDAY=1,-1', '1997-09-30', 10)).toEqual([
      '1997-09-30',
      '1997-10-01',
      '1997-10-31',
      '1997-11-01',
      '1997-11-30',
      '1997-12-01',
      '1997-12-31',
      '1998-01-01',
      '1998-01-31',
      '1998-02-01',
    ]);
  });

  it('every 18 months on the 10th to the 15th', () => {
    // "Every 18 months on the 10th thru 15th of the month for 10 occurrences".
    expect(
      expandRecurrence('FREQ=MONTHLY;INTERVAL=18;BYMONTHDAY=10,11,12,13,14,15', '1997-09-10', 10),
    ).toEqual([
      '1997-09-10',
      '1997-09-11',
      '1997-09-12',
      '1997-09-13',
      '1997-09-14',
      '1997-09-15',
      '1999-03-10',
      '1999-03-11',
      '1999-03-12',
      '1999-03-13',
    ]);
  });

  it('yearly in June and July', () => {
    // "Yearly in June and July for 10 occurrences", from 10 June 1997.
    expect(expandRecurrence('FREQ=YEARLY;BYMONTH=6,7', '1997-06-10', 10)).toEqual([
      '1997-06-10',
      '1997-07-10',
      '1998-06-10',
      '1998-07-10',
      '1999-06-10',
      '1999-07-10',
      '2000-06-10',
      '2000-07-10',
      '2001-06-10',
      '2001-07-10',
    ]);
  });

  it('every other year in January, February and March', () => {
    // "Every other year on January, February, and March for 10 occurrences".
    expect(expandRecurrence('FREQ=YEARLY;INTERVAL=2;BYMONTH=1,2,3', '1997-03-10', 10)).toEqual([
      '1997-03-10',
      '1999-01-10',
      '1999-02-10',
      '1999-03-10',
      '2001-01-10',
      '2001-02-10',
      '2001-03-10',
      '2003-01-10',
      '2003-02-10',
      '2003-03-10',
    ]);
  });
});

describe('expandRecurrence, on the days that trip calendars up', () => {
  it('skips the months that have no 31st, as the standard says', () => {
    // This is why a plan billed on the 31st cannot be exported as a plain FREQ=MONTHLY.
    expect(expandRecurrence('FREQ=MONTHLY', '2025-01-31', 5)).toEqual([
      '2025-01-31',
      '2025-03-31',
      '2025-05-31',
      '2025-07-31',
      '2025-08-31',
    ]);
  });

  it('skips the years that have no 29 February', () => {
    expect(expandRecurrence('FREQ=YEARLY', '2024-02-29', 3)).toEqual([
      '2024-02-29',
      '2028-02-29',
      '2032-02-29',
    ]);
  });

  it('finds the last day of every month with BYMONTHDAY=-1', () => {
    expect(expandRecurrence('FREQ=MONTHLY;BYMONTHDAY=-1', '2027-12-31', 4)).toEqual([
      '2027-12-31',
      '2028-01-31',
      '2028-02-29',
      '2028-03-31',
    ]);
  });

  it('takes the last of several days that the month has with BYSETPOS=-1', () => {
    expect(
      expandRecurrence('FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1', '2027-01-30', 4),
    ).toEqual(['2027-01-30', '2027-02-28', '2027-03-30', '2027-04-30']);
    expect(expandRecurrence('FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1', '2028-01-29', 3)).toEqual([
      '2028-01-29',
      '2028-02-29',
      '2028-03-29',
    ]);
  });

  it('takes the first of the set with BYSETPOS=1', () => {
    expect(expandRecurrence('FREQ=MONTHLY;BYMONTHDAY=10,20;BYSETPOS=1', '2025-01-10', 3)).toEqual([
      '2025-01-10',
      '2025-02-10',
      '2025-03-10',
    ]);
  });

  it('never returns a date before the start', () => {
    expect(expandRecurrence('FREQ=MONTHLY;BYMONTHDAY=1,-1', '2025-01-15', 2)).toEqual([
      '2025-01-31',
      '2025-02-01',
    ]);
  });

  it('crosses the end of a year', () => {
    expect(expandRecurrence('FREQ=MONTHLY;INTERVAL=3', '2025-11-15', 3)).toEqual([
      '2025-11-15',
      '2026-02-15',
      '2026-05-15',
    ]);
    expect(expandRecurrence('FREQ=DAILY;INTERVAL=28', '2025-12-20', 2)).toEqual([
      '2025-12-20',
      '2026-01-17',
    ]);
  });

  it.each([
    'FREQ=MONTHLY;COUNT=3',
    'FREQ=MONTHLY;UNTIL=20251231',
    'FREQ=WEEKLY;BYDAY=MO',
    'FREQ=HOURLY',
    'FREQ=MONTHLY;BYSETPOS=-1',
    'FREQ=WEEKLY;BYMONTHDAY=1',
    'FREQ=MONTHLY;INTERVAL=0',
    'FREQ=MONTHLY;BYMONTHDAY=0',
    'INTERVAL=2',
  ])('refuses a rule it cannot work out: %s', (rule) => {
    expect(() => expandRecurrence(rule, '2025-01-15', 3)).toThrow();
  });

  it('gives up on a rule that never fires instead of running for ever', () => {
    expect(expandRecurrence('FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30', '2025-01-15', 3)).toEqual([]);
  });
});
