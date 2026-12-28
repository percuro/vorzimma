import { describe, expect, it } from 'vitest';
import { de } from '../../i18n/de';
import type { TodaySource, TrainingBalance, TrainingToday } from '../../lib/types';
import { TRAINING } from '../../test/today';
import { along, below, marksOf, sunAt, WAY } from './arcMarks';
import { isOver, nextOf, partOf, soonest, type Entry } from './entries';
import { faultOf } from './fault';
import { adviceLine, balanceWord, challengeLine, trainingLine } from './lines';
import { spans } from './spans';

const HOUR = 60;

/** An entry with a time of day; with `to` it has real hours, like an event or the car */
function entry(key: string, minute: number, to?: number, change: Partial<Entry> = {}): Entry {
  return {
    key,
    topic: 'calendar',
    name: 'Familie',
    openUrl: '',
    part: partOf(minute / 60),
    minute,
    title: key,
    meta: '',
    path: null,
    clock: to === undefined ? undefined : { from: minute, to, title: key, place: null, yours: true },
    ...change,
  };
}

const ALL_DAY = entry('whole day', 0, undefined, { part: 'untimed' });
const LUNCH = entry('lunch', 12 * HOUR, undefined, { topic: 'food' });

describe('what is over and what comes next', () => {
  it('ends with its hours, or when it is ticked off', () => {
    const dentist = entry('dentist', 15 * HOUR, 16 * HOUR);
    expect([14, 15.5, 16, 17].map((hour) => isOver(dentist, hour * HOUR))).toEqual([false, false, true, true]);
    // A moment without a length is over after it, not at it
    const bell = entry('bell', 15 * HOUR, 15 * HOUR);
    expect([isOver(bell, 15 * HOUR), isOver(bell, 15 * HOUR + 1)]).toEqual([false, true]);
    // A meal has no hours of its own: only eaten is over
    expect(isOver(LUNCH, 20 * HOUR)).toBe(false);
    expect(isOver({ ...LUNCH, done: true }, 8 * HOUR)).toBe(true);
  });

  it('takes the first that is still to begin and is not only somebody else\'s', () => {
    const theirs = entry('their car', 10 * HOUR, 11 * HOUR);
    theirs.clock!.yours = false;
    const all = [entry('late', 18 * HOUR, 19 * HOUR), theirs, entry('running', 8 * HOUR, 12 * HOUR), entry('soon', 11 * HOUR, 12 * HOUR), LUNCH, ALL_DAY];
    expect(nextOf(all, 9 * HOUR)?.key).toBe('soon');
    expect(nextOf(all, 11 * HOUR)?.key).toBe('late');
    expect(nextOf(all, 20 * HOUR)).toBeNull();
  });

  it('leads with the tile of what is on within the next hours', () => {
    const car = entry('car', 14 * HOUR, 18 * HOUR, { topic: 'car' });
    expect(soonest([car, LUNCH], 11 * HOUR)).toBe('food');
    expect(soonest([car, LUNCH], 13 * HOUR + 30)).toBe('car');
    expect(soonest([car, LUNCH], 7 * HOUR)).toBeNull();
    // Events have no tile
    expect(soonest([entry('dentist', 12 * HOUR, 13 * HOUR)], 11 * HOUR)).toBeNull();
  });
});

describe('the way of the sun', () => {
  it('runs from six to ten, highest at two', () => {
    expect([5, 6, 14, 22, 23].map((hour) => along(hour * HOUR))).toEqual([0, 0, 0.5, 1, 1]);
    expect([0, 0.5, 1].map(below)).toEqual([1, 0, 1]);
  });

  it('is drawn where the sun and the marks stand', () => {
    const [rx, ry] = WAY.match(/A([\d.]+) ([\d.]+)/)!.slice(1).map(Number);
    for (const share of [0, 0.1, 0.3, 0.5, 0.8, 1]) {
      expect(((share * 100 - 50) / rx) ** 2 + ((below(share) * 100 - ry) / ry) ** 2).toBeCloseTo(1, 6);
    }
  });

  it('has no sun at night', () => {
    expect(sunAt(14 * HOUR)).toBe(0.5);
    expect(sunAt(2 * HOUR)).toBeNull();
    expect(sunAt(23 * HOUR)).toBeNull();
  });

  it('marks what has a time, and lets the one still to come stand for two at the same time', () => {
    const over = entry('over', 9 * HOUR, 9 * HOUR + 10);
    const soon = entry('soon', 9 * HOUR + 15, 10 * HOUR);
    const later = entry('later', 9 * HOUR + 20, 10 * HOUR);
    const marks = marksOf([ALL_DAY, LUNCH, later, soon, over], 9 * HOUR + 12, soon);
    expect(marks.map((mark) => [mark.key, mark.over, mark.next])).toEqual([['soon', false, true], ['lunch', false, false]]);
    // A day that is behind: all of it
    expect(marksOf([LUNCH, soon], null, null).every((mark) => mark.over)).toBe(true);
  });
});

describe('spans', () => {
  it('fills every row', () => {
    expect(spans([1, 1, 1, 1], 2)).toEqual([1, 1, 1, 1]);
    expect(spans([1, 1, 1], 2)).toEqual([1, 1, 2]);
    expect(spans([2, 1, 1, 1], 4)).toEqual([2, 1, 1, 4]);
    // What does not fit begins a new row, and the one before is filled up
    expect(spans([1, 2, 2], 4)).toEqual([1, 3, 4]);
    // Never wider than the page
    expect(spans([3], 2)).toEqual([2]);
    expect(spans([], 4)).toEqual([]);
  });

  it('adds up for any number of tiles', () => {
    for (const columns of [2, 3, 4]) {
      for (let tiles = 1; tiles < 9; tiles += 1) {
        const sum = spans(Array.from({ length: tiles }, (_, index) => 1 + (index % 2)), columns).reduce((total, size) => total + size, 0);
        expect(sum % columns).toBe(0);
      }
    }
  });
});

describe('faultOf', () => {
  const fault = (change: Partial<TodaySource>, admin = false) => faultOf({ kind: 'pomale', name: 'pomale', reason: null, key_holder: 'person', ...change }, admin, de);

  it('names the one thing this person can do', () => {
    expect(fault({ reason: 'timeout' }).action).toBe('retry');
    expect(fault({ reason: 'invalid' }).action).toBe('retry');
    expect(fault({ reason: 'no_key' }).action).toBe('profile');
    // The key of the household is the admins' matter
    expect(fault({ kind: 'kochma', reason: 'unauthorized', key_holder: 'household' }, true).action).toBe('admin');
    expect(fault({ kind: 'kochma', reason: 'unauthorized', key_holder: 'household' }).action).toBeNull();
    expect(fault({ reason: 'no_data' })).toMatchObject({ badge: null, action: null });
  });

  it('asks an admin to mend a calendar that moved, everyone to try again when it is only away', () => {
    expect(fault({ kind: 'calendar', name: 'Familie', reason: 'moved' }, true).action).toBe('admin');
    expect(fault({ kind: 'calendar', name: 'Familie', reason: 'moved' }).action).toBe('retry');
    expect(fault({ kind: 'calendar', name: 'Familie', reason: 'timeout' }, true).action).toBe('retry');
  });
});

describe('the balance of rennma', () => {
  const balance: TrainingBalance = { asks_feeling: false, advice: null, session: null, challenge: null };
  const day = (change: Partial<TrainingBalance> | null, sessions: TrainingToday['sessions'] = []): TrainingToday => ({ ...TRAINING.training!, sessions, balance: change && { ...balance, ...change } });
  const [planned, done] = TRAINING.training!.sessions;
  const advice = { level: 'steady', sport: 'run', minutes_from: 40, minutes_to: 60 } as const;

  it('says how intense a day without a plan may be, until something was trained', () => {
    expect(trainingLine(day({ advice }), de)).toBe('Heute zügig möglich');
    expect(adviceLine(day({ advice }), de)).toBe('Laufen · 40 bis 60 min');
    expect(adviceLine(day({ advice: { ...advice, minutes_from: 45, minutes_to: 45, sport: null } }), de)).toBe('45 min');
    expect(adviceLine(day({ advice: { level: 'rest', sport: null, minutes_from: null, minutes_to: null } }), de)).toBe('');
    expect(trainingLine(day({ advice }, [done]), de)).toBe('Rad');
    expect(adviceLine(day({ advice }, [done]), de)).toBe('');
  });

  it('first asks how one feels', () => {
    expect(trainingLine(day({ asks_feeling: true }), de)).toBe('Morgenbilanz offen');
    expect(balanceWord(day({ asks_feeling: true }, [planned]), de)).toBe('Morgenbilanz offen');
  });

  it('has a word for the session that is still to come', () => {
    expect(balanceWord(day({ session: 'rest' }, [planned, done]), de)).toBe('heute besser Pause');
    expect(balanceWord(day({}, [planned]), de)).toBeNull();
    expect(balanceWord(day({ session: 'easier' }, [done]), de)).toBeNull();
  });

  it('is silent with a rennma that has none', () => {
    expect(trainingLine(day(null), de)).toBe('Heute kein Training');
    expect([balanceWord(day(null, [planned]), de), challengeLine(day(null), de)]).toEqual([null, null]);
  });

  it('names the challenge, and that it is done', () => {
    expect(challengeLine(day({ challenge: { text: '2 Liter trinken', done: false } }), de)).toBe('2 Liter trinken');
    expect(challengeLine(day({ challenge: { text: '2 Liter trinken', done: true } }), de)).toBe('2 Liter trinken · Geschafft');
  });
});
