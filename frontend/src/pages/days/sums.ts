import type { Days } from '../../lib/types';
import type { Topic } from '../../lib/topics';
import type { Messages } from '../../i18n';

/** A day of habits in all the apps that count them */
export const habitsOn = (days: Days, day: string) => {
  const found = days.sources.flatMap((source) => source.habits.filter((habits) => habits.date === day));
  return { due: found.reduce((sum, habits) => sum + habits.due, 0), done: found.reduce((sum, habits) => sum + habits.done, 0) };
};

/** The week in numbers: what an app can count, in words, by its topic. */
export function weekSums(days: Days, t: Messages): Partial<Record<Topic, string>> {
  const over = days.end < days.date;
  const ahead = days.start > days.date;
  const sources = days.sources.filter((source) => source.status === 'ok');
  const sums: Partial<Record<Topic, string>> = {};

  const tasks = sources.flatMap((source) => source.tasks);
  const done = tasks.filter((task) => task.done).length;
  // What repeats counts once, with its next date, as machma counts its week
  const open = tasks.filter((task) => !task.done && !task.expected).length;
  if (over && done > 0) sums.chores = t.week.doneCount(done);
  else if (ahead && open > 0) sums.chores = t.week.dueCount(open);
  else if (!over && !ahead && done + open > 0) sums.chores = t.week.of(done, done + open);

  if (!ahead) {
    const habits = sources.flatMap((source) => source.habits);
    const due = habits.reduce((sum, day) => sum + day.due, 0);
    if (due > 0) sums.habits = t.week.of(habits.reduce((sum, day) => sum + day.done, 0), due);

    const trips = sources.flatMap((source) => (source.trips === null ? [] : [source.trips]));
    if (trips.length > 0) sums.car = t.week.trips(trips.reduce((sum, count) => sum + count, 0));
  }

  const trained = sources.flatMap((source) => source.sessions).filter((session) => session.done).reduce((minutes, session) => minutes + session.minutes, 0);
  if (trained > 0) sums.training = t.training.time(trained);
  return sums;
}
