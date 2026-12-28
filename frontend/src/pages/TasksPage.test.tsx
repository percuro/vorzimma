import { describe, expect, it } from 'vitest';
import { TasksPage } from './TasksPage';
import { ALEX, render, SAM, text } from '../test/render';
import type { TodaySource } from '../lib/types';
import { base, CAR, CHORES, HABITS, NO_HABITS } from '../test/today';
import { BOARD } from '../test/board';

const page = (sources: TodaySource[], me = SAM) =>
  render(<TasksPage />, [[['today'], { date: '2026-12-16', tomorrow: null, sources }], [['area', 5, 'tasks'], BOARD]], me);
const CONNECTED: TodaySource = { ...CHORES, scopes: ['read', 'tick', 'tasks'] };

describe('TasksPage', () => {
  it('shows the whole board of a connected machma, by when it is due', () => {
    const html = page([CONNECTED]);
    const words = text(html);
    expect(words).toContain('Überfällig Bad putzen Wohnung · dran: Emma überfällig, seit 2 Tagen');
    expect(words).toContain('Heute Müll raus Wohnung heute');
    expect(words).toContain('Demnächst Hecke schneiden Garten Sa 19.12.');
    expect(words).toContain('Irgendwann (1) Keller räumen');
    expect(words).toContain('Neue Aufgabe');
    expect(html).toContain('aria-label="Müll raus: mehr"');
    expect(words).not.toContain('Verbinde machma');
  });

  it('shows what is due today with a key that only reads, and offers to connect', () => {
    const html = page([CHORES]);
    const words = text(html);
    expect(words).toContain('Bad putzen Wohnung · dran: Emma');
    // machma sent two of three
    expect(words).toContain('und eine weitere in machma');
    expect(words).toContain('Verbinde machma');
    expect(words).not.toContain('Neue Aufgabe');
    expect(html).toContain('href="https://apps.example.org/g/2/tasks/41?from=home"');
  });

  it('shows the habits of today with the days before it', () => {
    const last_days = [10, 11, 12, 13, 14, 15, 16].map((day) => ({ date: `2026-12-${day}`, due: 3, done: day === 16 ? 1 : 3 }));
    const html = page([{ ...HABITS, habits: { ...HABITS.habits!, last_days } }]);
    expect(html).toContain('aria-pressed="false"><span class="sr-only">Donnerstag, 10. Dezember, 3 von 3 erledigt</span>');
    expect(html).toContain('aria-pressed="true" aria-current="date"><span class="sr-only">Mittwoch, 16. Dezember, 1 von 3 erledigt</span>');
    expect(text(html)).toContain('Lesen 10 von 20 Seiten');
    // A pomale that does not name the days
    expect(page([HABITS])).not.toContain('day-strip');
  });

  it('says when nothing is due, and when an app does not answer', () => {
    const none: TodaySource = { ...CHORES, chores: { ...CHORES.chores!, due: [], due_count: 0, done: 0 } };
    const words = text(page([none, { ...HABITS, habits: NO_HABITS }]));
    expect(words).toContain('Heute ist nichts fällig.');
    expect(words).toContain('Heute ist keine Gewohnheit fällig.');
    const down = page([{ ...base, id: 5, kind: 'machma', name: 'machma', key_holder: 'household', status: 'error', reason: 'timeout' }]);
    expect(text(down)).toContain('Erneut versuchen');
  });

  it('points an admin to the apps when there are none, and says so when only others are there', () => {
    expect(page([], ALEX)).toContain('href="/admin?open=add"');
    expect(text(page([CAR]))).toContain('Dafür ist noch keine App eingetragen.');
  });
});
