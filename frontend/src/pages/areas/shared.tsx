import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { TodaySource } from '../../lib/types';
import { useT } from '../../i18n';
import { keyPlace } from '../../lib/keyPlace';

/** What would go here with a connected app, and the way to connect it. */
export function ConnectHint({ source, children }: { source: Pick<TodaySource, 'id'>; children: ReactNode }) {
  const t = useT();
  return (
    <div className="notice connect-hint">
      <p>{children}</p>
      <Link className="button small" to={keyPlace('profile', source.id)}>{t.keys.connect}</Link>
    </div>
  );
}

export const AreaHead = ({ title }: { title: string }) => <div className="page-head"><h1>{title}</h1></div>;
