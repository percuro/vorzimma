import { describe, expect, it } from 'vitest';
import { render, text } from '../../test/render';
import type { WallDay, WallRead } from '../../lib/wall';
import { Wall } from './Wall';

const day = (date: string, rest: Partial<WallDay> = {}): WallDay => ({ day: date, meals: [], tasks: [], events: [], ...rest });

const WALL: WallRead = {
  name: 'Küche',
  version: '0.1.0',
  date: '2026-12-28',
  timezone: 'Europe/Vienna',
  backdrop: 'mountains',
  has_meals: true,
  has_tasks: true,
  has_events: true,
  missing: [],
  days: [
    day('2026-12-28', {
      meals: [{ slot: 'Abend', title: 'Gulasch', kind: 'recipe', done: false, daytime: 'evening' }],
      tasks: [
        { title: 'Müll hinaustragen', done: true, overdue_days: 0, name: 'Sam' },
        { title: 'Bad putzen', done: false, overdue_days: 2, name: 'Erika' },
      ],
      events: [
        { title: 'Zahnarzt', starts_on: '2026-12-28', ends_on: '2026-12-28', starts_at: '2026-12-28T08:00:00', ends_at: '2026-12-28T08:30:00' },
        { title: null, starts_on: '2026-12-28', ends_on: '2026-12-28', starts_at: '2026-12-28T18:00:00', ends_at: '2026-12-28T19:00:00' },
      ],
    }),
    day('2026-12-29', { tasks: [{ title: 'Papier', done: false, overdue_days: 0, name: null }] }),
    day('2026-12-30'),
  ],
};

const wall = (change: Partial<WallRead> = {}, now = '2026-12-28T17:42', asOf = '2026-12-28T17:40') =>
  render(<Wall wall={{ ...WALL, ...change }} now={now} asOf={asOf} />, []);

describe('Wall', () => {
  it('shows the time, the day and what is on, open things first', () => {
    const page = text(wall());
    expect(page).toContain('17:42');
    expect(page).toContain('Montag, 28. Dezember');
    expect(page).toContain('Gulasch');
    expect(page.indexOf('Bad putzen')).toBeLessThan(page.indexOf('Müll hinaustragen'));
    expect(page).toContain('erledigt von Sam');
    // What is private in the calendar is an appointment without its name
    expect(page).toContain('Termin');
  });

  it('has nothing to press', () => {
    expect(wall()).not.toMatch(/<(a|button|input)\b/);
  });

  it('dims what is done or over', () => {
    expect(wall().match(/<li class="over">/g)).toHaveLength(2);
  });

  it('leaves out what no app is there for', () => {
    const page = text(wall({ has_meals: false, has_events: false }));
    expect(page).not.toContain('Gulasch');
    expect(page).not.toContain('Zahnarzt');
    expect(page).toContain('Bad putzen');
  });

  it('says so when nothing is on', () => {
    const page = text(wall({ days: [day('2026-12-28')] }));
    for (const words of ['Nichts geplant', 'Nichts zu tun', 'Keine Termine']) expect(page).toContain(words);
  });

  it('never shows yesterday as today', () => {
    const page = text(wall({}, '2026-12-29T00:05'));
    expect(page).toContain('Dienstag, 29. Dezember');
    expect(page).not.toContain('Gulasch');
    expect(page).toContain('Papier');
    expect(text(wall({}, '2027-01-08T10:00'))).toContain('Zu diesem Tag gibt es noch keinen Stand.');
  });

  it('says how old it is and which app is silent', () => {
    expect(wall()).not.toContain('role="status"');
    expect(text(wall({}, '2026-12-28T17:53'))).toContain('Stand: 17:40');
    expect(text(wall({ missing: [{ name: 'machma', reason: 'unreachable' }] }))).toContain('Keine Antwort von machma');
  });

  it('is dimmed at night', () => {
    expect(wall()).not.toContain('night');
    expect(wall({}, '2026-12-28T22:10', '2026-12-28T22:10')).toContain('class="wall night"');
  });
});
