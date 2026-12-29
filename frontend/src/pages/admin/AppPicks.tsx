import { AppMark } from '../../components/AppMark';
import { useConnect } from '../../hooks/useConnect';
import { useOnline } from '../../hooks/useOnline';
import { useStepsT } from '../../i18n/steps';
import type { InvitableApp } from '../../lib/types';

interface AppPicksProps {
  label: string;
  apps: InvitableApp[];
  chosen: number[];
  onChange: (chosen: number[]) => void;
  /** Apps that are settled already, and the word for that */
  settled?: Map<number, string>;
  /** Where the browser returns to after allowing an app: this sheet */
  back: string;
}

/**
 * The apps to bring along with an invitation. An app takes part once the admin has allowed in it that people
 * are invited from here: that is asked for in one go, below the ones that are ready.
 */
export function AppPicks({ label, apps, chosen, onChange, settled, back }: AppPicksProps) {
  const s = useStepsT();
  const online = useOnline();
  const { leave, busy, failed } = useConnect();
  if (apps.length === 0) return null;
  // One somebody has already stays in the list, whether or not this admin could invite into it
  const ready = apps.filter((app) => app.allowed || settled?.has(app.source_id));
  const closed = apps.filter((app) => !ready.includes(app));
  const reasons = closed.map((app) => failed[app.source_id]).filter(Boolean);
  const turn = (id: number, on: boolean) => onChange(on ? [...chosen, id] : chosen.filter((entry) => entry !== id));
  return (
    <>
      {ready.length > 0 && (
        <fieldset className="options">
          <legend>{label}</legend>
          {ready.map((app) => {
            const already = settled?.get(app.source_id);
            return (
              <label key={app.source_id} className="option">
                <input type="checkbox" checked={!!already || chosen.includes(app.source_id)} disabled={!!already} onChange={(e) => turn(app.source_id, e.target.checked)} />
                <span className="row-icon"><AppMark kind={app.kind} /></span>
                <span className="main">
                  <span className="title">{app.name}</span>
                  {(already || app.group_name) && <span className="meta">{already ?? s.into(app.group_name!)}</span>}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      {closed.length > 0 && (
        <div className="form">
          {ready.length === 0 && <p className="hint m-0">{s.allowText}</p>}
          {reasons.length > 0 && <p className="error m-0" role="alert">{reasons.join(' ')}</p>}
          <button
            type="button"
            className="button quiet wide"
            disabled={busy || !online}
            onClick={() => leave({ apps: closed.map((app) => ({ id: app.source_id, name: app.name })), invite: true, back })}
          >
            {(ready.length === 0 ? s.allow : s.allowMore)(closed.length, closed[0].name)}
          </button>
        </div>
      )}
    </>
  );
}
