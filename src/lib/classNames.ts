/** Joins class names, skipping anything falsy: `cx('a', isActive && 'b')`. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}
