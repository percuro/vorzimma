import { describe, expect, it } from 'vitest';
import { BOARD, task } from '../test/board';
import { occurrence, withTicked } from './tasks';

const titles = (ticked: ReturnType<typeof task>[], board = BOARD) =>
  withTicked(board, new Map(ticked.map((entry) => [occurrence(entry), { task: entry }]))).map((entry) => `${entry.title} ${entry.due_on}`);

describe('withTicked', () => {
  it('orders by the date, what has none comes last', () => {
    expect(titles([])).toEqual(['Bad putzen 2026-12-14', 'Müll raus 2026-12-16', 'Hecke schneiden 2026-12-19', 'Keller räumen null']);
  });

  it('keeps what was ticked off in its place, before and after machma has taken it off the board', () => {
    const bin = BOARD.tasks[1]!;
    const after = { ...BOARD, tasks: BOARD.tasks.filter((entry) => entry !== bin) };
    expect(titles([bin])).toEqual(titles([]));
    expect(titles([bin], after)).toEqual(titles([]));
  });

  it('shows the next date of a repeating task beside the one that is done', () => {
    const bath = BOARD.tasks[0]!;
    const after = { ...BOARD, tasks: [{ ...bath, due_on: '2026-12-21', stored_due_on: '2026-12-21', status: 'soon' as const }] };
    expect(titles([bath], after)).toEqual(['Bad putzen 2026-12-14', 'Bad putzen 2026-12-21']);
  });
});
