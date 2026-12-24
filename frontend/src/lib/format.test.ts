import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFormat } from './format';

describe('createFormat', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('formats calendar days per language, without the device time zone', () => {
    expect(createFormat('de').date('2026-12-01')).toBe('01.12.2026');
    expect(createFormat('en').date('2026-12-01T23:30:00')).toBe('01/12/2026');
    expect(createFormat('de').date(null)).toBe('–');
  });

  it('shows a moment from the server (UTC) in the device time zone', () => {
    vi.stubEnv('TZ', 'Europe/Vienna');
    expect(createFormat('de').moment('2026-12-01T07:00:00')).toBe('01.12.2026, 08:00');
    expect(createFormat('de').moment('2026-12-01T07:00:00Z')).toBe('01.12.2026, 08:00');
  });

  it('keeps the wall-clock time an app sent, whatever the device time zone', () => {
    vi.stubEnv('TZ', 'America/New_York');
    expect(createFormat('de').clock('2026-12-01T14:05:00')).toBe('14:05');
    expect(createFormat('de').clock('2026-12-01T07:30:00.000000')).toBe('07:30');
  });

  it('formats money without its sign, also in a currency Intl does not know', () => {
    expect(createFormat('de').money(-2350, 'EUR').replace(/\s/g, ' ')).toBe('23,50 €');
    expect(createFormat('en').money(2350, 'EUR')).toBe('€23.50');
    expect(createFormat('de').money(150, 'XYZ').replace(/\s/g, ' ')).toBe('1,50 XYZ');
    expect(createFormat('de').euros(-124_050).replace(/\s/g, ' ')).toBe('1.241 €');
    expect(createFormat('en').euros(124_040)).toBe('€1,240');
    expect(createFormat('de').number(48210)).toBe('48.210');
  });
});
