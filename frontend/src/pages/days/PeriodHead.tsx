import { ChevronLeftIcon, ChevronRightIcon } from '../../components/Icons';

interface Turn {
  label: string;
  onTurn: () => void;
}

/** The head of the week and the planner: what is shown, and the way to the one before and after it.
 * `now`: the way back to today, where that is not in it. */
export function PeriodHead({ title, period, before, after, now }: { title: string; period: string; before: Turn; after: Turn; now: Turn | null }) {
  return (
    <div className="page-head period">
      <h1>{title}</h1>
      <p role="status">{period}</p>
      <div className="turn">
        {now && <button type="button" className="button small" onClick={now.onTurn}>{now.label}</button>}
        <button type="button" className="icon-button" aria-label={before.label} onClick={before.onTurn}><ChevronLeftIcon /></button>
        <button type="button" className="icon-button" aria-label={after.label} onClick={after.onTurn}><ChevronRightIcon /></button>
      </div>
    </div>
  );
}
