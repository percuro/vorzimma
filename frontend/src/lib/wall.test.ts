import { describe, expect, it } from 'vitest';
import { fit, isNight, isOver, momentIn, type WallEvent } from './wall';

const event = (ends_at: string | null): WallEvent => ({ title: 'Zahnarzt', starts_on: '2026-12-28', ends_on: '2026-12-28', starts_at: ends_at && '2026-12-28T15:00:00', ends_at });

describe('the clock on the wall', () => {
  it('goes by the household, whatever zone the device is set to', () => {
    const at = new Date('2026-12-28T23:30:00Z');
    expect(momentIn('Europe/Vienna', at)).toBe('2026-12-29T00:30');
    expect(momentIn('America/New_York', at)).toBe('2026-12-28T18:30');
  });

  it('is dimmed from ten until six', () => {
    expect(['21:59', '22:00', '00:00', '05:59', '06:00'].map((time) => isNight(`2026-12-28T${time}`))).toEqual([false, true, true, true, false]);
  });

  it('knows what is over; what has no time never is', () => {
    expect(isOver(event('2026-12-28T16:00:00'), '2026-12-28T15:59')).toBe(false);
    expect(isOver(event('2026-12-28T16:00:00'), '2026-12-28T16:00')).toBe(true);
    expect(isOver(event(null), '2026-12-28T23:59')).toBe(false);
  });
});

describe('fit', () => {
  const odd = (n: number) => n % 2 === 1;

  it('shows everything where there is room, also what is over', () => {
    expect(fit([1, 2, 3], 3, odd)).toEqual({ shown: [1, 2, 3], more: 0 });
  });

  it('lets go of what is over first', () => {
    expect(fit([1, 2, 3, 4], 3, odd)).toEqual({ shown: [2, 4], more: 0 });
  });

  it('keeps a line to say how many are left', () => {
    expect(fit([2, 4, 6, 8], 3, odd)).toEqual({ shown: [2, 4], more: 2 });
  });
});
