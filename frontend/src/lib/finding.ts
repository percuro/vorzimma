import type { Messages } from '../i18n';
import { appAbout, appPlaces, ownPlaces, type Place } from '../i18n/places';
import { APP_NAME } from '../app/brand';
import { todayEntries } from '../pages/today/entries';
import { addable, type Addable } from './adding';
import { dayItems, joined } from './dayItems';
import type { Format } from './format';
import { appHref } from './openApp';
import { plain } from './search';
import { TOPIC, type Topic } from './topics';
import type { Days, Me, Today, TodaySource } from './types';

/** Something the search can lead to: a page here (`to`), one in an app (`href`), or a form of the "+" (`add`). */
export interface Found {
  key: string;
  title: string;
  meta: string;
  /** Other words it is found by */
  also: string;
  /** null: the overview itself */
  topic: Topic | null;
  to?: string;
  href?: string;
  add?: Addable;
}

interface Said {
  day: Today | undefined;
  /** What the apps know about the days after today */
  ahead: Days | undefined;
  me: Pick<Me, 'role'>;
  lang: 'de' | 'en';
  t: Messages;
  f: Format;
  /** "enter it here" */
  here: string;
}

/** The part of an app's address that says which group or household it opens with. */
const groupOf = (url: string) => /\/g\/(\d+)/.exec(url)?.[1];

function inApp(place: Place, source: TodaySource): string {
  const group = groupOf(source.open_url);
  if (place.at === null || (place.at.includes('{g}') && !group)) return appHref(source.open_url);
  return appHref(source.open_url, place.at.replace('{g}', group ?? ''));
}

const calendarOn = (day: string) => `/calendar?view=month&day=${day}`;

/** Everything there is to find, in the order it is shown where two fit alike: places first, then what is on. */
export function everything({ day, ahead, me, lang, t, f, here }: Said): Found[] {
  const found: Found[] = [];
  const sources = day?.sources ?? [];
  const { can } = addable(sources);
  for (const place of ownPlaces) {
    if (place.admin && me.role !== 'admin') continue;
    if (place.kinds && !sources.some((source) => place.kinds!.includes(source.kind))) continue;
    const [title, also] = place[lang];
    found.push({ key: place.at, title, meta: APP_NAME, also, topic: place.topic ?? null, to: place.at });
  }
  for (const source of sources) {
    if (source.kind === 'calendar') continue;
    const about = appAbout[source.kind][lang];
    found.push({ key: `a${source.id}`, title: source.name, meta: about, also: '', topic: TOPIC[source.kind], href: appHref(source.open_url) });
    appPlaces[source.kind].forEach((place, index) => {
      const [title, also] = place[lang];
      const add = can.find((entry) => entry.what === place.what && entry.source.id === source.id);
      found.push({ key: `p${source.id}-${index}`, title, meta: joined([source.name, add && here]), also: `${also} ${about}`, topic: place.topic ?? TOPIC[source.kind], ...(add ? { add } : { href: inApp(place, source) }) });
    });
  }
  if (day) {
    for (const entry of todayEntries(day, t, f)) {
      const calendar = entry.topic === 'calendar';
      found.push({ key: entry.key, title: entry.title, meta: joined([t.nav.today, entry.meta, !calendar && entry.name]), also: '', topic: entry.topic, ...(calendar ? { to: calendarOn(day.date) } : { href: appHref(entry.openUrl, entry.path) }) });
    }
  }
  if (ahead) {
    // Of what repeats, the next time is enough
    const seen = new Set<string>();
    for (const item of dayItems(ahead, t, f)) {
      const name = `${item.source.id} ${item.title}`;
      if (seen.has(name)) continue;
      seen.add(name);
      const calendar = item.source.kind === 'calendar';
      found.push({ key: item.key, title: item.title, meta: joined([f.short(item.day), item.meta, !calendar && item.source.name]), also: '', topic: TOPIC[item.source.kind], ...(calendar ? { to: calendarOn(item.day) } : { href: appHref(item.source.open_url, item.path) }) });
    }
  }
  return found;
}

const wordsOf = (text: string) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** One letter wrong, missing, too many or two swapped, as happens on a phone; `word` may go on. */
export function almost(typed: string, word: string): boolean {
  let at = 0;
  while (at < typed.length && typed[at] === word[at]) at += 1;
  const goesOn = (skipTyped: number, skipWord: number) => word.slice(at + skipWord).startsWith(typed.slice(at + skipTyped));
  return goesOn(1, 1) || goesOn(1, 0) || goesOn(0, 1) || (typed[at] === word[at + 1] && typed[at + 1] === word[at] && goesOn(2, 2));
}

const SURE_ENOUGH = 5;
const MOST = 12;

/**
 * What fits, the best first: a word of the name counts more than another word for the same thing. Every word
 * typed must fit. Only where nothing does, a slip of the finger is forgiven.
 */
export function ranked(all: Found[], typed: string): Found[] {
  const words = wordsOf(typed);
  if (words.length === 0) return [];
  const whole = words.join(' ');
  const fitting = (forgiving: boolean) => {
    const hits: { found: Found; far: number }[] = [];
    for (const found of all) {
      const title = wordsOf(found.title);
      const others = wordsOf(`${found.also} ${found.meta}`);
      const farOf = (word: string) => {
        if (title.some((other) => other.startsWith(word))) return 0;
        if (title.some((other) => other.includes(word))) return 1;
        if (others.some((other) => other.startsWith(word))) return 2;
        if (others.some((other) => other.includes(word))) return 3;
        return forgiving && word.length >= SURE_ENOUGH && [...title, ...others].some((other) => almost(word, other)) ? 4 : Infinity;
      };
      const far = words.reduce((sum, word) => sum + farOf(word), 0);
      if (far < Infinity) hits.push({ found, far: title.join(' ').startsWith(whole) ? -1 : far });
    }
    return hits;
  };
  const exact = fitting(false);
  return (exact.length > 0 ? exact : fitting(true)).sort((a, b) => a.far - b.far).slice(0, MOST).map((hit) => hit.found);
}
