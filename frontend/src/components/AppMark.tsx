import type { AppKind } from '../lib/types';
import { CalendarIcon } from './Icons';
import fahrma from '../app/apps/fahrma.svg';
import kochma from '../app/apps/kochma.svg';
import leistma from '../app/apps/leistma.svg';
import machma from '../app/apps/machma.svg';
import pomale from '../app/apps/pomale.svg';
import rennma from '../app/apps/rennma.svg';
import teilma from '../app/apps/teilma.svg';

const ICONS: Record<Exclude<AppKind, 'calendar'>, string> = { fahrma, kochma, leistma, machma, pomale, rennma, teilma };

/** An app's own icon, or a drawn sign for a calendar; the name always stands beside it, so it is decoration. */
export function AppMark({ kind, className = 'app-mark' }: { kind: AppKind; className?: string }) {
  if (kind === 'calendar') return <span className={`${className} drawn`}><CalendarIcon /></span>;
  return (
    <span className={className}>
      <img src={ICONS[kind]} alt="" />
    </span>
  );
}
