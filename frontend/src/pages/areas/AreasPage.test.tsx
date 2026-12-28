import { afterEach, describe, expect, it, vi } from 'vitest';
import { AreasPage } from './AreasPage';
import { render, SAM, text } from '../../test/render';
import type { Today, TodaySource } from '../../lib/types';
import { CALENDAR, CAR, CHORES, HABITS, KITCHEN } from '../../test/today';

const page = (sources: TodaySource[]) =>
  render(<AreasPage />, [[['today'], { date: '2026-12-16', tomorrow: null, sources } satisfies Today]], SAM);

const at = (hour: number) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 16, hour, 30));
};

describe('AreasPage', () => {
  afterEach(() => vi.useRealTimers());

  it('leads to the areas and opens every app, on the page its pane shows', () => {
    const html = page([KITCHEN, HABITS]);
    expect(html).toContain('<nav aria-label="Bereiche">');
    expect(html).toContain('href="/areas/food"');
    expect(html).not.toContain('href="/areas/car"');
    expect(html).toContain('href="https://kochma.example.org/?via=provider&amp;from=home"');
    expect(html).toContain('title="kochma öffnen"');
  });

  it('says each area’s day in a line', () => {
    at(9);
    const words = text(page([KITCHEN, HABITS, CHORES, CAR]));
    expect(words).toContain('Essen Heute Gulasch · 7 Dinge auf der Einkaufsliste');
    expect(words).toContain('Die Apps kochma pomale machma fahrma');
    expect(words).toContain('Auto Golf unterwegs mit Alex, seit Di 15.12. · Für dich reserviert ab 14:00');
  });

  it('calls the car free only when no trip is open and nothing is reserved any more', () => {
    at(19);
    const car = (change: Partial<NonNullable<TodaySource['car']>>) => text(page([{ ...CAR, car: { ...CAR.car!, reservations: [], open_trips: [], ...change } }]));
    expect(car({})).toContain('Das Auto ist frei');
    // The reservation was over at six
    expect(car({ reservations: CAR.car!.reservations })).toContain('Das Auto ist frei');
    const trip = CAR.car!.open_trips[0];
    expect(car({ open_trips: [trip] })).toContain('Golf unterwegs mit Alex, seit Di 15.12.');
    expect(car({ open_trips: [trip] })).not.toContain('frei');
    const own = car({ open_trips: [{ ...trip, car: 'Polo' }, { ...trip, mine: true }] });
    expect(own).toContain('Deine Fahrt mit Golf läuft, seit Di 15.12. · Polo unterwegs mit Alex');
    expect(own).not.toContain('frei');
    const long = car({ reservations: [{ ...CAR.car!.reservations[1], starts_at: '2026-12-14T08:00:00' }] });
    expect(long).toContain('Golf reserviert für Alex bis Fr 18.12. 09:00');
    expect(long).not.toContain('frei');
  });

  it('tells two apps of one kind apart by their names', () => {
    const html = page([KITCHEN, { ...KITCHEN, id: 77, name: 'Hütte' }]);
    expect(html).toContain('href="/areas/food?source=77"');
    expect(text(html)).toContain('Hütte Heute Gulasch');
  });

  it('leaves calendars out: they are no apps', () => {
    expect(text(page([KITCHEN, CALENDAR]))).not.toContain('Familie');
    expect(text(page([CALENDAR]))).toContain('Noch sind keine Apps eingetragen.');
  });

  it('says why an app has nothing to say', () => {
    const words = text(page([
      { ...KITCHEN, status: 'error', reason: 'timeout', kitchen: null },
      { ...HABITS, status: 'unconfigured', reason: 'no_key', habits: null },
    ]));
    expect(words).toContain('kochma keine Antwort');
    expect(words).toContain('pomale nicht verbunden');
  });
});
