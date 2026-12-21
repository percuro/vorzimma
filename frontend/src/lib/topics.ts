import type { AppKind } from './types';

/** What an entry is about; kochma has two of them, its meals and its list. */
export type Topic = 'habits' | 'chores' | 'food' | 'shopping' | 'car' | 'calendar';

export const TOPIC: Record<AppKind, Topic> = { pomale: 'habits', machma: 'chores', kochma: 'food', fahrma: 'car', calendar: 'calendar' };
