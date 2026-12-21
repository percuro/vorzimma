import type { CSSProperties, ReactNode } from 'react';
import { CheckIcon } from './Icons';
import { sparks } from '../lib/touch';

interface TickRowProps {
  /** The same entry can stand in the day and in its sheet: both follow */
  entry: string;
  title: string;
  meta?: ReactNode;
  done: boolean;
  /** 0 to 1, for an amount that is partly there */
  share?: number;
  /** What a tap leads to: sparks only for something that gets done */
  finishes: boolean;
  /** A tap that asks something first, instead of ticking off: whether the question is open */
  expanded?: boolean;
  onTick: () => void;
  children?: ReactNode;
}

/** A row that is ticked off by a tap anywhere on it. `children`: further controls at its end. */
export function TickRow({ entry, title, meta, done, share = 0, finishes, expanded, onTick, children }: TickRowProps) {
  const part = !done && share > 0;
  return (
    <li className="tick-row">
      <button
        type="button"
        className={done ? 'row done' : 'row'}
        aria-pressed={expanded === undefined ? done : undefined}
        aria-expanded={expanded}
        data-tick={entry}
        onClick={(event) => {
          if (finishes) sparks(event.currentTarget.querySelector('.tick') ?? event.currentTarget);
          onTick();
        }}
      >
        <span className={`tick${done ? ' on' : part ? ' part' : ''}`} style={{ '--p': `${share * 100}%` } as CSSProperties}>{!part && <CheckIcon />}</span>
        <span className="main">
          <span className="title">{title}</span>
          {meta && <span className="meta">{meta}</span>}
        </span>
      </button>
      {children}
    </li>
  );
}
