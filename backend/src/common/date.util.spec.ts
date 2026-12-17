import { formatDateOnly } from './date.util';

describe('formatDateOnly', () => {
  it('formats PostgreSQL date values returned as local Date objects without shifting the day', () => {
    expect(formatDateOnly(new Date(2026, 11, 25))).toBe('2026-12-25');
  });

  it('accepts ISO date and timestamp strings', () => {
    expect(formatDateOnly('2026-12-25')).toBe('2026-12-25');
    expect(formatDateOnly('2026-12-25T00:00:00.000Z')).toBe('2026-12-25');
  });

  it('rejects locale-formatted values', () => {
    expect(() => formatDateOnly('Fri Dec 25 2026')).toThrow('Unexpected date format');
  });
});
