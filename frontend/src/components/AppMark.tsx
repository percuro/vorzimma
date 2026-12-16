import type { AppKind } from '../lib/types';
import fahrma from '../app/apps/fahrma.svg';
import kochma from '../app/apps/kochma.svg';
import machma from '../app/apps/machma.svg';
import pomale from '../app/apps/pomale.svg';

const ICONS: Record<AppKind, string> = { fahrma, kochma, machma, pomale };

/** An app's own icon; the name always stands beside it, so the icon is decoration. */
export function AppMark({ kind, className = 'app-mark' }: { kind: AppKind; className?: string }) {
  return (
    <span className={className}>
      <img src={ICONS[kind]} alt="" />
    </span>
  );
}
