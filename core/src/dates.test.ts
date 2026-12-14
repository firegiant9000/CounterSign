import { describe, expect, it } from 'vitest';
import {
  addDays,
  compareLocalDate,
  daysBetween,
  isLocalDate,
  toLocalDate,
} from './dates';

describe('years 0000-0099', () => {
  it('addDays keeps the year and pads it to 4 digits', () => {
    expect(addDays('0026-11-16', 1)).toBe('0026-11-17');
    expect(addDays('0000-02-28', 1)).toBe('0000-02-29');
    expect(addDays('0000-12-31', 1)).toBe('0001-01-01');
  });
  it('daysBetween treats year 0 as a leap year', () => {
    expect(daysBetween('0000-02-28', '0000-03-01')).toBe(2);
    expect(daysBetween('0026-11-16', '0026-11-17')).toBe(1);
  });
});

describe('local dates', () => {
  it('formats the local calendar day', () => {
    expect(toLocalDate(new Date(2026, 10, 14, 23, 30))).toBe('2026-11-14');
    expect(toLocalDate(new Date(2026, 0, 5, 0, 0))).toBe('2026-01-05');
  });
  it('accepts only real days', () => {
    expect(isLocalDate('2026-02-28')).toBe(true);
    expect(isLocalDate('2028-02-29')).toBe(true);
    expect(isLocalDate('2026-02-30')).toBe(false);
    expect(isLocalDate('2026-2-3')).toBe(false);
    expect(isLocalDate('2026-11-14T00:00:00Z')).toBe(false);
    expect(isLocalDate('')).toBe(false);
  });
  it('orders days', () => {
    expect(compareLocalDate('2026-03-02', '2026-03-10')).toBeLessThan(0);
    expect(compareLocalDate('2026-03-10', '2026-03-10')).toBe(0);
  });
});
