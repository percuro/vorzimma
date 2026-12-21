import { describe, expect, it } from 'vitest';
import { addDays, mondayOf, monthStart, validDay, weekNumber, weekdayIndex } from './dates';

describe('dates', () => {
  it('counts days and weeks over the end of a year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
    expect(weekdayIndex('2026-12-20')).toBe(6);
  });

  it('numbers the weeks as ISO 8601 does', () => {
    for (const [day, week] of [['2026-12-20', 51], ['2026-12-31', 53], ['2027-01-03', 53], ['2027-01-04', 1], ['2024-12-30', 1], ['2023-01-01', 52]] as const) {
      expect(weekNumber(day), day).toBe(week);
    }
  });

  it('starts months, also the ones around', () => {
    expect(monthStart('2026-12-31', 1)).toBe('2027-01-01');
    expect(monthStart('2027-01-31', -1)).toBe('2026-12-01');
    expect(monthStart('2026-12-16')).toBe('2026-12-01');
  });

  it('takes only real days from an address', () => {
    expect(validDay('2026-02-28')).toBe('2026-02-28');
    for (const wrong of [null, '', '2026-02-30', '2026-2-3', 'today', '2026-13-01']) expect(validDay(wrong)).toBeNull();
  });
});
