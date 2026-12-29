import { Link } from 'react-router-dom';
import { AppMark } from '../components/AppMark';
import { queryState } from '../components/queryState';
import { SettingRow } from '../components/SettingRow';
import { useApps } from '../hooks/useApps';
import { useConnect } from '../hooks/useConnect';
import { useOnline } from '../hooks/useOnline';
import { useT } from '../i18n';
import { useStepsT } from '../i18n/steps';
import type { ChainApp } from '../lib/chain';
import type { AccountKey } from '../lib/types';
import { toConnect } from './account/toConnect';

const HERE = '/steps';
const asChain = (app: AccountKey): ChainApp => ({ id: app.source_id, name: app.name });

/** Connecting the apps in one go: where an invitation leads to, and "all of them" in the profile. */
export function StepsPage() {
  const t = useT();
  const s = useStepsT();
  const apps = useApps();
  const online = useOnline();
  const { leave, busy, failed } = useConnect();
  const waiting = queryState([apps], !!apps.data);
  if (waiting) return <><h1>{s.title}</h1>{waiting}</>;

  const open = toConnect(apps.data!);
  const done = apps.data!.filter((app) => app.connected);
  const inviter = open.find((app) => app.invited_by)?.invited_by;
  const begin = (chosen: AccountKey[]) => leave({ apps: chosen.map(asChain), back: HERE });
  return (
    <div className="single">
      <h1>{s.title}</h1>
      <p>{open.length > 0 ? (inviter ? s.invited(inviter) : s.intro) : done.length > 0 ? s.all : s.nothing}</p>
      {open.length + done.length > 0 && (
        <ul className="group">
          {open.map((app) => (
            <SettingRow
              key={app.source_id}
              icon={<AppMark kind={app.kind} />}
              title={app.name}
              value={failed[app.source_id] ? <span className="error m-0">{failed[app.source_id]}</span> : t.keys.can[app.kind]}
              onOpen={() => begin([app])}
              disabled={busy || !online}
            />
          ))}
          {done.map((app) => (
            <li key={app.source_id} className="row">
              <span className="row-icon"><AppMark kind={app.kind} /></span>
              <span className="main"><span className="title">{app.name}</span></span>
              <span className="badge ok">{t.keys.connected}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="button-row">
        {open.length > 0 ? (
          <>
            <button type="button" className="button primary" disabled={busy || !online} onClick={() => begin(open)}>{s.connectAll(open.length, open[0].name)}</button>
            <Link className="button quiet" to="/">{s.later}</Link>
          </>
        ) : <Link className="button primary" to="/">{s.toToday}</Link>}
      </div>
    </div>
  );
}
