import { describe, expect, it } from 'vitest';
import { CALENDAR, CAR, CHORES, HABITS, KITCHEN, SHARED } from '../test/today';
import { addable, asItStands } from './adding';

const what = (sources: Parameters<typeof addable>[0]) => addable(sources).can.map((entry) => entry.what);

describe('addable', () => {
  it('needs no more than the old key for a line on the shopping list', () => {
    expect(addable([KITCHEN])).toEqual({ can: [{ what: 'shopping', source: KITCHEN }], more: true });
  });

  it('offers what the apps were connected for, in one order whatever the order of the apps', () => {
    const all = [{ ...SHARED, scopes: ['groups'] }, { ...CHORES, scopes: ['read', 'tasks'] }, { ...CAR, scopes: ['read', 'drive'] }, { ...KITCHEN, scopes: ['read', 'kitchen'] }];
    expect(what(all)).toEqual(['shopping', 'meal', 'reservation', 'task', 'expense']);
    expect(addable(all).more).toBe(false);
  });

  it('leaves out an app that is silent, without asking to connect it again', () => {
    const silent = { ...CAR, scopes: ['read', 'drive'], status: 'error' as const, reason: 'timeout' as const, car: null };
    expect(addable([silent])).toEqual({ can: [], more: false });
  });

  it('has nothing for apps that take nothing', () => {
    expect(addable([HABITS, CALENDAR])).toEqual({ can: [], more: false });
  });
});

describe('asItStands', () => {
  const ticked = { ...KITCHEN, kitchen: { ...KITCHEN.kitchen!, shopping_count: 0 } };

  it('is the app of the last answer, so that a tick shows in the sheet it was made in', () => {
    expect(asItStands({ what: 'shopping', source: KITCHEN }, addable([ticked]).can).source).toBe(ticked);
  });

  it('stays with what was opened while the app is silent', () => {
    expect(asItStands({ what: 'shopping', source: KITCHEN }, []).source).toBe(KITCHEN);
  });
});
