import type { Task, TaskBoard } from './areaTypes';

/** What is to be done next stands open, the rest waits behind a line of its own. */
export const NEXT = ['overdue', 'today', 'soon'] as const;
export const REST = ['later', 'someday', 'paused'] as const;

/** One date of a task: a repeating one that is ticked off comes back with the next. */
export const occurrence = (task: Task) => `${task.id}-${task.stored_due_on ?? ''}`;

/** The board with what was ticked off here still in its place, so that nothing moves under the finger. */
export function withTicked(board: TaskBoard, ticked: ReadonlyMap<string, { task: Task }>): Task[] {
  const open = board.tasks.filter((task) => !ticked.has(occurrence(task)));
  const kept = [...ticked.values()].map(({ task }) => task);
  return [...open, ...kept].sort((a, b) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || a.title.localeCompare(b.title));
}
