import type { Task, TaskBoard } from '../lib/areaTypes';

/** The household of the samples on machma's board. */
export const task = (change: Partial<Task>): Task => ({
  id: 1, list_id: 1, title: 'Bad putzen', note: null, rule: { freq: 'once', interval: 1 }, due_on: '2026-12-16', stored_due_on: '2026-12-16',
  assign_mode: 'open', assignee_id: null, rotation: [], status: 'today', overdue_days: 0, version: 1, path: null, ...change,
});

export const BOARD: TaskBoard = {
  today: '2026-12-16',
  lists: [{ id: 1, name: 'Wohnung', archived: false }, { id: 2, name: 'Garten', archived: false }],
  people: [{ id: 1, name: 'Emma' }, { id: 2, name: 'Sam' }],
  tasks: [
    task({ id: 41, due_on: '2026-12-14', stored_due_on: '2026-12-14', status: 'overdue', overdue_days: 2, assign_mode: 'rotation', assignee_id: 1, rotation: [1, 2] }),
    task({ id: 42, title: 'Müll raus' }),
    task({ id: 43, title: 'Hecke schneiden', list_id: 2, due_on: '2026-12-19', stored_due_on: '2026-12-19', status: 'soon' }),
    task({ id: 44, title: 'Keller räumen', due_on: null, stored_due_on: null, status: 'someday' }),
  ],
};
