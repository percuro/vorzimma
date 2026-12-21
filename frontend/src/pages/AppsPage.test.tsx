import { describe, expect, it } from 'vitest';
import { AppsPage } from './AppsPage';
import { render, SAM, text } from '../test/render';
import type { Today, TodaySource } from '../lib/types';
import { CALENDAR, CAR, CHORES, HABITS, KITCHEN } from '../test/today';

const page = (sources: TodaySource[]) =>
  render(<AppsPage />, [[['today'], { date: '2026-12-16', tomorrow: null, sources } satisfies Today]], SAM);

describe('AppsPage', () => {
  it('opens every app, on the page its pane shows', () => {
    const html = page([KITCHEN, HABITS]);
    expect(html).toContain('<nav aria-label="Apps">');
    expect(html).toContain('href="https://kochma.example.org/?via=provider&amp;from=home"');
    expect(html).toContain('title="kochma öffnen"');
  });

  it('says each app’s day in a line', () => {
    const words = text(page([KITCHEN, HABITS, CHORES, CAR]));
    expect(words).toContain('kochma Heute Gulasch · 7 Dinge auf der Einkaufsliste');
    expect(words).toContain('pomale 1 von 3 heute');
    expect(words).toContain('machma 3 offen, eine davon überfällig');
    expect(words).toContain('fahrma Für dich reserviert ab 14:00');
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
    expect(words).toContain('pomale Schlüssel fehlt');
  });
});
