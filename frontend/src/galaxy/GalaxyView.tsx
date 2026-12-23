import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { WorkoutsSource } from '../lib/types';
import { useI18n } from '../i18n';
import { useFormat } from '../hooks/useFormat';
import { ChevronLeftIcon, ListIcon, PlusIcon } from '../components/Icons';
import { intlLocale } from '../lib/format';
import { appHref } from '../lib/openApp';
import { today } from './day';
import { Galaxy } from './galaxy';
import { canDraw } from './painter';
import { ALL, isShown, LEVEL_COLOURS, radiusOf, shareOf, spaceOf, SPORT_ORDER, type Filter, type Space, type Star } from './space';
import { WorkoutList } from './WorkoutList';

const DOT_SIZES = [8, 8, 10, 12, 14, 17];
const HINT_TIME = 1800;

const glyph = (body: ReactNode) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{body}</svg>;
const PlayIcon = () => glyph(<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />);
const PauseIcon = () => glyph(<path d="M8.5 6v12M15.5 6v12" strokeWidth="3.5" />);
const TurnIcon = () => glyph(<><ellipse cx="12" cy="12" rx="9.5" ry="4" /><path d="M12 2.5c2.2 0 4 4.3 4 9.5s-1.8 9.5-4 9.5" /></>);

const isoDay = (at: number) => new Date(at).toISOString().slice(0, 10);

/** Four months around the disc, and each new year on the line where it begins. */
function labelsOf(space: Space, locale: string) {
  const month = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
  const months = [0, 3, 6, 9].map((number) => {
    const angle = (number / 6) * Math.PI - Math.PI / 2;
    return { text: month.format(Date.UTC(2026, number, 1)), x: Math.cos(angle) * 1.19, y: Math.sin(angle) * 1.19, year: false };
  });
  const years: typeof months = [];
  for (let year = new Date(space.start).getUTCFullYear() + 1; Date.UTC(year, 0, 1) <= space.end; year += 1) {
    years.push({ text: String(year), x: 0, y: -radiusOf(shareOf(space, Date.UTC(year, 0, 1))), year: true });
  }
  return [...months, ...years];
}

/** The whole screen as a night sky: every workout a star. The page's frame waits behind it. */
export function GalaxyView({ source }: { source: WorkoutsSource }) {
  const { t: { galaxy: g, common, training, nav }, lang } = useI18n();
  const f = useFormat();
  const navigate = useNavigate();
  const cameFromHere = useLocation().key !== 'default';
  const { workouts } = source;
  const space = useMemo(() => spaceOf(workouts, today()), [workouts]);
  const labels = useMemo(() => labelsOf(space, intlLocale(lang)), [space, lang]);
  const [drawable] = useState(canDraw);

  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const galaxy = useRef<Galaxy>(null);

  const [filter, setFilter] = useState<Filter>(ALL);
  const [until, setUntil] = useState<number | null>(null);
  const [selected, setSelected] = useState<Star | null>(null);
  const [playing, setPlaying] = useState(false);
  const [list, setList] = useState(!drawable);
  const [view, setView] = useState(0);
  const [hint, setHint] = useState<string | null>(g.hint);

  const end = until ?? space.end;
  const shown = useMemo(() => space.stars.filter((star) => isShown(star, filter)), [space, filter]);
  const there = useMemo(() => shown.filter((star) => star.at <= end), [shown, end]);
  const sports = SPORT_ORDER.map((name, index) => ({ name, index })).filter(({ index }) => space.stars.some((star) => star.sport === index));
  const years = [...new Set(space.stars.map((star) => star.year))].reverse();

  const pick = useCallback((star: Star | null, move = false) => {
    setSelected(star);
    if (star) setHint(null);
    galaxy.current?.select(star, move);
  }, []);

  // What lies behind is out of reach while the sky covers it
  useEffect(() => {
    const behind = document.querySelectorAll<HTMLElement>('.topbar, .skip-link');
    behind.forEach((element) => { element.inert = true; });
    document.documentElement.classList.add('in-the-galaxy');
    return () => {
      behind.forEach((element) => { element.inert = false; });
      document.documentElement.classList.remove('in-the-galaxy');
    };
  }, []);

  useEffect(() => {
    if (!canvas.current || !root.current || !tags.current) return;
    const [line] = tags.current.getElementsByTagName('line');
    const [circle] = tags.current.getElementsByTagName('circle');
    const elements = tags.current.querySelectorAll('span');
    const drawn = new Galaxy(
      canvas.current, space,
      { labels: labels.map((label, index) => ({ ...label, element: elements[index] })), line, circle, cardTop: () => card.current?.offsetTop ?? 0 },
      { onSelect: (star) => pick(star), onTime: setUntil, onPlay: setPlaying, onTouch: () => setHint(null) },
    );
    galaxy.current = drawn;
    const box = root.current;
    const size = () => drawn.resize(box.clientWidth, box.clientHeight, Math.max(0, (head.current?.offsetHeight ?? 0) - 24), Math.max(0, (foot.current?.offsetHeight ?? 0) - 30));
    size();
    drawn.arrive();
    const observer = new ResizeObserver(size);
    observer.observe(box);
    return () => {
      observer.disconnect();
      drawn.dispose();
      galaxy.current = null;
    };
  }, [space, labels, pick]);

  useEffect(() => galaxy.current?.setFilter(filter), [filter, space]);

  const changedView = useRef(0);
  useEffect(() => () => window.clearTimeout(changedView.current), []);
  const nextView = () => {
    const next = (view + 1) % g.views.length;
    pick(null);
    setView(next);
    setHint(g.views[next]);
    window.clearTimeout(changedView.current);
    changedView.current = window.setTimeout(() => setHint(null), HINT_TIME);
    galaxy.current?.show(next);
  };
  const choose = (change: Partial<Filter>) => {
    if (selected) pick(null);
    setFilter({ ...filter, ...change });
  };
  const closeCard = () => {
    pick(null);
    canvas.current?.focus({ preventScroll: true });
  };
  const back = () => (cameFromHere ? navigate(-1) : navigate('/'));

  // Heard on the document: after the browser's way back nothing in the sky has the focus
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      const at = event.target as Node;
      // A dialog on top of the sky keeps its own
      if (event.key !== 'Escape' || !root.current || !(root.current.contains(at) || at.contains(root.current))) return;
      if (selected) closeCard();
      else back();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  });

  const place = selected ? there.indexOf(selected) : -1;
  const minutes = there.reduce((sum, star) => sum + star.workout.minutes, 0);
  const share = shareOf(space, end) * 100;
  const chip = (key: string | number, text: string, on: boolean, change: Partial<Filter>) => <button key={key} type="button" aria-pressed={on} onClick={() => choose(change)}>{text}</button>;

  return (
    <div ref={root} className="galaxy">
      {drawable && <canvas ref={canvas} tabIndex={0} role="img" aria-label={g.canvas} hidden={list} />}
      <div ref={tags} className="gx-tags" aria-hidden="true" hidden={list}>
        {labels.map((label) => <span key={label.text} className={label.year ? 'year' : undefined}>{label.text}</span>)}
        <svg><line /><circle /></svg>
      </div>

      {list && (
        <div className="gx-list" tabIndex={-1}>
          {!drawable && <p>{g.noPicture}</p>}
          <WorkoutList key={`${filter.sport} ${filter.year}`} source={source} stars={shown} />
        </div>
      )}

      <div ref={head} className="gx-head">
        <div className="gx-bar">
          <button type="button" className="gx-icon" aria-label={g.back} onClick={back}><ChevronLeftIcon /></button>
          <h1>{g.title}</h1>
          {drawable && !list && <button type="button" className="gx-icon" aria-label={g.showView(g.views[(view + 1) % g.views.length])} onClick={nextView}><TurnIcon /></button>}
          {drawable && <button type="button" className="gx-icon" aria-label={g.list} aria-pressed={list} onClick={() => { if (selected) pick(null); if (playing) galaxy.current?.play(); if (filter.level >= 0) choose({ level: -1 }); setList(!list); }}><ListIcon /></button>}
        </div>
        <div className="gx-chips" role="group" aria-label={g.filter}>
          {sports.length > 1 && chip('all', g.allSports, filter.sport < 0, { sport: -1 })}
          {sports.length > 1 && sports.map(({ name, index }) => chip(name, name === 'other' ? g.other : training.sports[name], filter.sport === index, { sport: index }))}
          {years.length > 1 && chip('years', g.allYears, filter.year === 0, { year: 0 })}
          {years.length > 1 && years.map((year) => chip(year, String(year), filter.year === year, { year }))}
        </div>
      </div>

      <div ref={foot} className="gx-foot" hidden={list} style={{ visibility: selected ? 'hidden' : undefined }}>
        <p className="gx-hint" data-off={hint === null || undefined}>{hint ?? g.hint}</p>
        <div className="gx-sum">
          <strong>{f.number(there.length)} <small>{g.count(there.length)}</small></strong>
          <span>{g.hours(f.number(Math.round(minutes / 60)), f.month(isoDay(end)))}</span>
        </div>
        <div className="gx-play">
          <button type="button" className="gx-icon" aria-label={playing ? g.pause : g.play} onClick={() => galaxy.current?.play()}>{playing ? <PauseIcon /> : <PlayIcon />}</button>
          <span style={{ '--v': `${share}%` } as CSSProperties}>
            <input
              type="range" min={0} max={1000} value={Math.round(share * 10)} aria-label={g.time} aria-valuetext={f.month(isoDay(end))}
              onChange={(event) => {
                const at = space.start + (Number(event.target.value) / 1000) * (space.end - space.start);
                galaxy.current?.setTime(at);
                setUntil(at);
              }}
            />
          </span>
        </div>
        <div className="gx-levels" role="group" aria-label={g.level}>
          {g.levels.slice(1).map((name, index) => (
            <button key={name} type="button" aria-pressed={filter.level === index + 1} onClick={() => choose({ level: filter.level === index + 1 ? -1 : index + 1 })}>
              <Dot level={index + 1} />{name}
            </button>
          ))}
        </div>
      </div>

      <div ref={card} className="gx-card" data-up={selected !== null || undefined} aria-live="polite">
        {selected && (
          <>
            <div className="gx-title">
              <Dot level={selected.level} size={22} />
              <div>
                <h2>{training.sports[selected.workout.sport]}</h2>
                <p>{f.weekday(selected.workout.date)}, {f.date(selected.workout.date)}</p>
              </div>
              <button type="button" className="gx-icon gx-close" aria-label={common.close} onClick={closeCard}><PlusIcon /></button>
            </div>
            <dl>
              <div><dt>{g.minutes}</dt><dd>{f.number(selected.workout.minutes)}</dd></div>
              {selected.workout.km !== null && selected.workout.km > 0 && <div><dt>{g.km}</dt><dd>{f.number(Math.round(selected.workout.km * 10) / 10)}</dd></div>}
              {selected.workout.load !== null && <div><dt>{g.load}</dt><dd>{f.number(selected.workout.load)}</dd></div>}
            </dl>
            <p>{selected.level > 0 ? g.intensity(g.levels[selected.level]) : g.noHeartRate}</p>
            <a className="gx-wide" href={appHref(source.open_url, source.path.replace('{id}', String(selected.workout.id)))}>{nav.openApp(source.name)}</a>
            <div className="gx-step">
              <button type="button" disabled={place <= 0} onClick={() => pick(there[place - 1], true)}>{g.before}</button>
              <button type="button" disabled={place < 0 || place === there.length - 1} onClick={() => pick(there[place + 1], true)}>{g.after}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const Dot = ({ level, size = DOT_SIZES[level] }: { level: number; size?: number }) => <i className="star-dot" style={{ '--c': LEVEL_COLOURS[level], '--s': `${size}px` } as CSSProperties} />;
