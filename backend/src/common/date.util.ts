export function formatDateOnly(value: unknown): string | undefined {
  if (value == null || value === '') return undefined;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new TypeError('Invalid date value returned from database');
    }

    return [
      String(value.getFullYear()).padStart(4, '0'),
      String(value.getMonth() + 1).padStart(2, '0'),
      String(value.getDate()).padStart(2, '0'),
    ].join('-');
  }

  if (typeof value !== 'string') {
    throw new TypeError('Unexpected date value returned from database');
  }

  const match = /^(\d{4}-\d{2}-\d{2})(?:$|T|\s)/.exec(value.trim());
  if (!match) {
    throw new TypeError('Unexpected date format returned from database');
  }

  return match[1];
}
