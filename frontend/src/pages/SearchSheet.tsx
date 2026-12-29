import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n, useT } from '../i18n';
import { useSearchT } from '../i18n/places';
import { useDays } from '../hooks/useDays';
import { useFormat } from '../hooks/useFormat';
import { useSession } from '../hooks/useSession';
import { useToday } from '../hooks/useToday';
import { Badge } from '../components/Badge';
import { BrandMark } from '../components/BrandMark';
import { ChevronRightIcon } from '../components/Icons';
import { Sheet } from '../components/Sheet';
import { addable, asItStands, type Addable } from '../lib/adding';
import { addDays } from '../lib/dates';
import { AHEAD_DAYS } from '../lib/dayItems';
import { everything, ranked, type Found } from '../lib/finding';
import { AddForm } from './areas/AddSheet';
import '../styles/areas.css';

/**
 * Where is it? Leads to the page or the sheet that is about what was typed, here or in one of the apps, and to
 * what is on in the next weeks. What one can put in from here opens its form in place of the search.
 */
export function SearchSheet({ onClose }: { onClose: () => void }) {
  const s = useSearchT();
  const t = useT();
  const f = useFormat();
  const { lang } = useI18n();
  const me = useSession();
  const { today } = useToday();
  // The calendar asks for the same days in "Coming up"
  const { days } = useDays(addDays(me.today, 1), addDays(me.today, AHEAD_DAYS));
  const list = useRef<HTMLUListElement>(null);
  const [typed, setTyped] = useState('');
  const [adding, setAdding] = useState<Addable | null>(null);
  if (adding) return <AddForm {...asItStands(adding, addable(today.data?.sources ?? []).can)} onClose={onClose} />;
  const hits = ranked(everything({ day: today.data, ahead: days.data, me, lang, t, f, here: s.here }), typed);
  const asked = typed.trim() !== '';
  return (
    <Sheet name={s.open} title={s.title} onClose={onClose}>
      <form
        className="finder"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          // Enter: the first one, which is the best
          list.current?.querySelector<HTMLElement>('a, button')?.click();
        }}
      >
        <label className="field">
          <span>{s.label}</span>
          <input data-first="" type="search" value={typed} onChange={(event) => setTyped(event.target.value)} maxLength={80} autoComplete="off" autoCapitalize="none" enterKeyHint="go" aria-describedby="search-hint" />
        </label>
        <p id="search-hint" className="foot" role="status">{!asked ? s.hint : hits.length > 0 ? s.found(hits.length) : s.none}</p>
        {hits.length > 0 && (
          <ul className="group" ref={list}>
            {hits.map((hit) => <li key={hit.key}><Hit hit={hit} onAdd={setAdding} onClose={onClose} /></li>)}
          </ul>
        )}
      </form>
    </Sheet>
  );
}

function Hit({ hit, onAdd, onClose }: { hit: Found; onAdd: (add: Addable) => void; onClose: () => void }) {
  const { add, to, href } = hit;
  const inside: ReactNode = (
    <>
      {hit.topic ? <Badge topic={hit.topic} /> : <span className="sign" aria-hidden="true"><BrandMark /></span>}
      <span className="main">
        <span className="title">{hit.title}</span>
        <span className="meta">{hit.meta}</span>
      </span>
      <ChevronRightIcon />
    </>
  );
  if (add) return <button type="button" className="row" onClick={() => onAdd(add)}>{inside}</button>;
  // The page behind may be the one that is open: then only its address changes, and nothing else would close this
  if (to) return <Link className="row" to={to} onClick={onClose}>{inside}</Link>;
  return <a className="row" href={href}>{inside}</a>;
}
