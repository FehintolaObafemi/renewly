import type { IsoDate } from '../lib/dates';

/**
 * A small reader for calendar files (.ics, RFC 5545), for tests only. It is written from
 * the standard and shares no code with `src/lib/ics.ts`, so that the tests check the export
 * against the format rather than against itself.
 *
 * It is strict on purpose: a file that breaks a rule of the format makes `parseIcs` throw.
 * `expandRecurrence` works out the dates of a repeating event the way a calendar app does.
 */

/** One line of a calendar file: `NAME;PARAM=value:value`. */
export interface IcsProperty {
  name: string;
  params: Record<string, string>;
  /** The value as written in the file, still escaped. */
  value: string;
}

/** A `BEGIN:X` ... `END:X` block: its own lines and the blocks inside it. */
export interface IcsComponent {
  name: string;
  properties: IcsProperty[];
  components: IcsComponent[];
}

const MAX_LINE_BYTES = 75;
const utf8 = new TextEncoder();

/** Splits the file into its physical lines, insisting on CR LF endings and the length limit. */
function physicalLines(text: string): string[] {
  if (!text.endsWith('\r\n')) throw new Error('The file must end with CR LF');
  const lines = text.slice(0, -2).split('\r\n');
  lines.forEach((line, index) => {
    const where = `line ${index + 1}`;
    if (/[\r\n]/.test(line)) throw new Error(`${where} has a line break that is not CR LF`);
    if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(line)) {
      throw new Error(`${where} cuts a character in half`);
    }
    const bytes = utf8.encode(line).length;
    if (bytes > MAX_LINE_BYTES) throw new Error(`${where} is ${bytes} bytes long (75 at most)`);
    if (line === '') throw new Error(`${where} is empty`);
  });
  return lines;
}

/** Joins lines that were folded: a line that starts with a space continues the one before. */
function unfold(lines: readonly string[]): string[] {
  const logical: string[] = [];
  for (const line of lines) {
    if (line.startsWith(' ') || line.startsWith('\t')) {
      const previous = logical.pop();
      if (previous === undefined) throw new Error('The first line cannot be a continuation');
      logical.push(previous + line.slice(1));
    } else {
      logical.push(line);
    }
  }
  return logical;
}

function parseLine(line: string): IcsProperty {
  const match = /^([A-Za-z0-9-]+)((?:;[A-Za-z0-9-]+=[^;:]*)*):(.*)$/s.exec(line);
  if (!match) throw new Error(`Not a calendar line: "${line}"`);
  const [, name = '', paramText = '', value = ''] = match;
  const params: Record<string, string> = {};
  for (const param of paramText.split(';').filter(Boolean)) {
    const [key = '', paramValue = ''] = param.split('=');
    params[key.toUpperCase()] = paramValue;
  }
  return { name: name.toUpperCase(), params, value };
}

/**
 * Reads a calendar file and returns its outermost block, which must be a VCALENDAR.
 * Throws when the text breaks the format: wrong line endings, a line over 75 bytes, a
 * character cut in half by folding, a line that is not `NAME:value`, or blocks that do
 * not open and close in pairs.
 */
export function parseIcs(text: string): IcsComponent {
  const root: IcsComponent = { name: 'ROOT', properties: [], components: [] };
  const open: IcsComponent[] = [root];
  for (const line of unfold(physicalLines(text))) {
    const property = parseLine(line);
    const current = open.at(-1) ?? root;
    if (property.name === 'BEGIN') {
      const component: IcsComponent = { name: property.value, properties: [], components: [] };
      current.components.push(component);
      open.push(component);
    } else if (property.name === 'END') {
      if (open.length === 1 || current.name !== property.value) {
        throw new Error(`END:${property.value} does not close ${current.name}`);
      }
      open.pop();
    } else {
      if (current === root) throw new Error(`${property.name} is outside every block`);
      current.properties.push(property);
    }
  }
  if (open.length > 1) throw new Error(`${open.at(-1)?.name} is never closed`);
  const [calendar, ...others] = root.components;
  if (calendar?.name !== 'VCALENDAR' || others.length > 0) {
    throw new Error('The file must be exactly one VCALENDAR block');
  }
  return calendar;
}

/** The blocks of one kind directly inside a block: `blocks(calendar, 'VEVENT')`. */
export function blocks(component: IcsComponent, name: string): IcsComponent[] {
  return component.components.filter((child) => child.name === name);
}

/** The one property with this name in a block. Throws when there is none, or more than one. */
export function property(component: IcsComponent, name: string): IcsProperty {
  const found = component.properties.filter((candidate) => candidate.name === name);
  const [only] = found;
  if (found.length !== 1 || only === undefined) {
    throw new Error(`Expected one ${name} in ${component.name} but found ${found.length}`);
  }
  return only;
}

/** True when the block has a property with this name. */
export function hasProperty(component: IcsComponent, name: string): boolean {
  return component.properties.some((candidate) => candidate.name === name);
}

/** The text of a property as a person would read it: escapes undone, `\n` a real line break. */
export function text(component: IcsComponent, name: string): string {
  return property(component, name).value.replace(/\\([\\;,nN])/g, (_match, escaped: string) =>
    escaped === 'n' || escaped === 'N' ? '\n' : escaped,
  );
}

/** A date property (`VALUE=DATE`, written `20250619`) as `2025-06-19`. Throws for anything else. */
export function dateValue(component: IcsComponent, name: string): IsoDate {
  const { params, value } = property(component, name);
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (params.VALUE !== 'DATE' || !match) {
    throw new Error(`${name} is not a calendar date: "${value}"`);
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

/**
 * A duration such as `-P2DT15H` in seconds: negative before, positive after.
 * Throws for anything that is not a duration.
 */
export function durationSeconds(value: string): number {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    value,
  );
  if (!match || value.endsWith('P') || value.endsWith('T')) {
    throw new Error(`Not a duration: "${value}"`);
  }
  const [, sign, weeks = '0', days = '0', hours = '0', minutes = '0', seconds = '0'] = match;
  const total =
    Number(weeks) * 604_800 +
    Number(days) * 86_400 +
    Number(hours) * 3_600 +
    Number(minutes) * 60 +
    Number(seconds);
  return sign === '-' ? -total : total;
}

/** The parts of a recurrence rule: `FREQ=MONTHLY;INTERVAL=3` gives `{ FREQ: 'MONTHLY', INTERVAL: '3' }`. */
export function ruleParts(rule: string): Record<string, string> {
  const parts: Record<string, string> = {};
  for (const part of rule.split(';')) {
    const [key, value, ...rest] = part.split('=');
    if (!key || !value || rest.length > 0) throw new Error(`Not a rule part: "${part}"`);
    if (key in parts) throw new Error(`${key} appears twice in "${rule}"`);
    parts[key] = value;
  }
  return parts;
}

const SUPPORTED_PARTS = ['FREQ', 'INTERVAL', 'BYMONTH', 'BYMONTHDAY', 'BYSETPOS'];

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoDate(year: number, month: number, day: number): IsoDate {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

function addDays(date: IsoDate, days: number): IsoDate {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const moved = new Date(Date.UTC(year, month - 1, day + days));
  return isoDate(moved.getUTCFullYear(), moved.getUTCMonth() + 1, moved.getUTCDate());
}

function numberList(value: string | undefined): number[] | null {
  if (value === undefined) return null;
  const numbers = value.split(',').map(Number);
  if (numbers.some((number) => !Number.isInteger(number) || number === 0)) {
    throw new Error(`Not a list of whole numbers: "${value}"`);
  }
  return numbers;
}

/**
 * The days of one month that a rule picks. A day the month does not have is ignored, as
 * the standard says: BYMONTHDAY=31 picks nothing in April. A negative day counts from the
 * end of the month: -1 is its last day.
 */
function daysOfMonth(year: number, month: number, monthDays: number[] | null, startDay: number) {
  const length = daysInMonth(year, month);
  const days = (monthDays ?? [startDay])
    .map((day) => (day < 0 ? length + day + 1 : day))
    .filter((day) => day >= 1 && day <= length);
  return [...new Set(days)].sort((a, b) => a - b).map((day) => isoDate(year, month, day));
}

/** Keeps the dates at the given positions of a period's set: 1 is the first, -1 the last. */
function atPositions(dates: IsoDate[], positions: number[] | null): IsoDate[] {
  if (positions === null) return dates;
  const picked = positions
    .map((position) => dates.at(position > 0 ? position - 1 : position))
    .filter((date) => date !== undefined);
  return [...new Set(picked)].sort();
}

/**
 * The first `count` dates of an all-day event that starts on `start` and repeats by `rule`,
 * worked out the way RFC 5545 tells calendar apps to: the start date itself, then every
 * date the rule produces after it, with dates that do not exist (30 February) skipped.
 *
 * It knows FREQ (DAILY, WEEKLY, MONTHLY, YEARLY), INTERVAL, BYMONTH, BYMONTHDAY and
 * BYSETPOS, which is everything Renewly writes. Any other part makes it throw, so that a
 * test fails loudly instead of quietly ignoring a rule it cannot check.
 */
export function expandRecurrence(rule: string, start: IsoDate, count: number): IsoDate[] {
  const parts = ruleParts(rule);
  const unknown = Object.keys(parts).filter((key) => !SUPPORTED_PARTS.includes(key));
  if (unknown.length > 0) throw new Error(`This reader does not know ${unknown.join(', ')}`);

  const interval = Number(parts.INTERVAL ?? '1');
  if (!Number.isInteger(interval) || interval < 1) throw new Error('INTERVAL must be 1 or more');
  const months = numberList(parts.BYMONTH);
  const monthDays = numberList(parts.BYMONTHDAY);
  const positions = numberList(parts.BYSETPOS);
  if (positions !== null && months === null && monthDays === null) {
    throw new Error('BYSETPOS needs another BY part to choose from');
  }
  const [startYear = 0, startMonth = 1, startDay = 1] = start.split('-').map(Number);

  /** The dates of the nth period (day, week, month or year) counted from the start. */
  const period = (n: number): IsoDate[] => {
    switch (parts.FREQ) {
      case 'DAILY':
      case 'WEEKLY': {
        if (months !== null || monthDays !== null) {
          throw new Error(`This reader does not combine ${parts.FREQ} with BYMONTH or BYMONTHDAY`);
        }
        return [addDays(start, n * interval * (parts.FREQ === 'WEEKLY' ? 7 : 1))];
      }
      case 'MONTHLY': {
        if (months !== null) throw new Error('This reader does not combine MONTHLY with BYMONTH');
        const monthIndex = startYear * 12 + (startMonth - 1) + n * interval;
        const year = Math.floor(monthIndex / 12);
        return atPositions(
          daysOfMonth(year, (monthIndex % 12) + 1, monthDays, startDay),
          positions,
        );
      }
      case 'YEARLY': {
        const year = startYear + n * interval;
        const dates = (months ?? [startMonth])
          .slice()
          .sort((a, b) => a - b)
          .flatMap((month) => daysOfMonth(year, month, monthDays, startDay));
        return atPositions(dates, positions);
      }
      default:
        throw new Error(`This reader does not know FREQ=${parts.FREQ}`);
    }
  };

  const dates: IsoDate[] = [];
  // Far more periods than any test needs, so that a rule that never fires cannot hang a test.
  for (let n = 0; dates.length < count && n < count * 50; n += 1) {
    for (const date of period(n)) {
      if (date >= start && dates.length < count) dates.push(date);
    }
  }
  return dates;
}
