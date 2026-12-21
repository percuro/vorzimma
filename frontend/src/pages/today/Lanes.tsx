import type { CarToday } from '../../lib/types';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';
import { clockNow } from '../../lib/dates';

const QUARTERS = 96;

/**
 * The car's day as a scale of quarters of an hour: your time in the light, the others' in white, the
 * long mark is now. A trip that began today has no time in fahrma, so only one from before is drawn.
 */
export function Lanes({ car, day }: { car: CarToday; day: string }) {
  const t = useT();
  const f = useFormat();
  const now = clockNow();
  const minutes = (moment: string) => (moment.slice(0, 10) < day ? 0 : moment.slice(0, 10) > day ? 1440 : Number(moment.slice(11, 13)) * 60 + Number(moment.slice(14, 16)));
  const cars = [...new Set([...car.reservations, ...car.open_trips].map((entry) => entry.car))];
  const spans = [
    ...car.open_trips.filter((trip) => trip.date < day).map((trip) => ({ car: trip.car, from: 0, to: minutes(`${day}T${now}`), mine: trip.mine, text: `${trip.mine ? t.today.you : trip.name}, ${t.today.car.stillOut}` })),
    ...car.reservations
      .filter((r) => r.starts_at.slice(0, 10) <= day && r.ends_at.slice(0, 10) >= day)
      .map((r) => ({ car: r.car, from: minutes(r.starts_at), to: minutes(r.ends_at), mine: r.mine, text: `${r.mine ? t.today.you : r.name}, ${r.starts_at.slice(0, 10) < day ? t.today.until(f.clock(r.ends_at)) : r.ends_at.slice(0, 10) > day ? t.days.from(f.clock(r.starts_at)) : `${f.clock(r.starts_at)}–${f.clock(r.ends_at)}`}` })),
  ].filter((span) => span.to > span.from);
  const at = (minute: number) => 3 + (minute / 1440) * 384;
  return (
    <>
      {(cars.length > 0 ? cars : ['']).map((name) => {
        const mine = spans.filter((span) => span.car === name);
        return (
          <div key={name} className="lane">
            {cars.length > 1 && <p className="sub">{name}</p>}
            <svg viewBox="0 0 390 40" preserveAspectRatio="none" aria-hidden="true">
              {Array.from({ length: QUARTERS + 1 }, (_, index) => {
                const minute = index * 15;
                const hit = mine.filter((span) => span.from <= minute && minute <= span.to);
                return <line key={index} className={hit.some((span) => span.mine) ? 'mine' : hit.length > 0 ? 'theirs' : undefined} x1={at(minute)} x2={at(minute)} y1={index % 24 ? 14 : 8} y2="32" />;
              })}
              <line className="time" x1={at(minutes(`${day}T${now}`))} x2={at(minutes(`${day}T${now}`))} y1="0" y2="40" />
            </svg>
          </div>
        );
      })}
      <div className="scale" aria-hidden="true"><span>{f.clock(`${day}T00:00:00`)}</span><span>{f.clock(`${day}T12:00:00`)}</span><span>24</span></div>
      {spans.length > 0 && (
        <ul className="legend-of-lanes">
          {spans.map((span, index) => <li key={index} className={span.mine ? 'mine' : undefined}>{cars.length > 1 && `${span.car}: `}{span.text}</li>)}
        </ul>
      )}
    </>
  );
}
