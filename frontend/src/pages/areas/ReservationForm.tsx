import { useState, type FormEvent } from 'react';
import type { TodaySource } from '../../lib/types';
import type { CarArea, Reservation } from '../../lib/areaTypes';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { useArea, useAreaWrite } from '../../hooks/useArea';
import { useSending } from '../../hooks/useSending';
import { useFeedback } from '../../components/feedback-context';
import { queryState } from '../../components/queryState';
import { Sheet } from '../../components/Sheet';
import { addDays, clockNow, daysBetween, nextQuarter, plusMinutes, validDay } from '../../lib/dates';

const USUAL = 120;

interface Props {
  source: TodaySource;
  /** The car it is about; the first one when it is open */
  car?: number;
  /** One that is there already: change or cancel it */
  reservation?: Reservation;
  /** The day a new one is for; today without it */
  day?: string;
  onClose: () => void;
}

/** A car for a time. From the "+" the cars are read first, so the form waits for them inside its sheet. */
export function ReservationForm(props: Props) {
  const w = useAreaT();
  const area = useArea<CarArea>(props.source, 'car');
  const ready = area.data !== undefined;
  return (
    <Sheet name={w.reservation} title={props.reservation ? w.reservation : w.reserve} fields step={ready ? 'form' : 'wait'} onClose={props.onClose}>
      {queryState([area], ready) ?? <Fields {...props} area={area.data!} />}
    </Sheet>
  );
}

function Fields({ source, car, reservation, day, onClose, area }: Props & { area: CarArea }) {
  const t = useT();
  const w = useAreaT();
  const { confirm } = useFeedback();
  const write = useAreaWrite(source);
  const [busy, send] = useSending(onClose);
  const [carId, setCarId] = useState(reservation?.car_id ?? car ?? area.cars[0]?.id);
  const [person, setPerson] = useState(reservation?.user_id ?? area.people.find((entry) => entry.me)?.id ?? area.people[0]?.id);
  const [start, setStart] = useState(() => reservation?.starts_at.slice(0, 16) ?? nextQuarter(`${day ?? area.today}T${clockNow()}`));
  const [end, setEnd] = useState(() => reservation?.ends_at.slice(0, 16) ?? plusMinutes(start, USUAL));
  const [note, setNote] = useState(reservation?.note ?? '');
  const wrong = end <= start;

  // The end comes along: to the new day, and past a start that has overtaken it
  const begin = (next: string) => {
    setStart(next);
    const [before, after] = [validDay(start.slice(0, 10)), validDay(next.slice(0, 10))];
    if (!before || !after || next.length < 16) return;
    const moved = `${addDays(end.slice(0, 10), daysBetween(before, after))}${end.slice(10)}`;
    setEnd(moved > next ? moved : plusMinutes(next, USUAL));
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (wrong) return;
    const body = { car_id: carId, user_id: person, starts_at: start, ends_at: end, note: note.trim() || null };
    const name = area.cars.find((entry) => entry.id === carId)?.name ?? '';
    void send(() => (reservation ? write('PUT', `reservations/${reservation.id}`, body, t.common.saved) : write('POST', 'reservations', body, w.reserved(name))));
  };
  const cancel = async () => {
    if (await confirm(w.cancelSure, { confirmLabel: w.cancelReservation, danger: true })) await send(() => write('DELETE', `reservations/${reservation!.id}`, null, w.cancelled));
  };
  const moment = (label: string, value: string, change: (next: string) => void, min?: string) => (
    <fieldset className="moment">
      <legend>{label}</legend>
      <input type="date" aria-label={`${label}, ${w.day}`} value={value.slice(0, 10)} min={min} onChange={(event) => change(`${event.target.value}T${value.split('T')[1]}`)} required />
      <input type="time" aria-label={`${label}, ${w.time}`} value={value.split('T')[1]} step={900} onChange={(event) => change(`${value.split('T')[0]}T${event.target.value}`)} required />
    </fieldset>
  );
  return (
    <>
      <form className="form" onSubmit={save}>
        {area.cars.length > 1 && (
          <label className="field">
            <span>{w.whichCar}</span>
            <select value={carId} onChange={(event) => setCarId(Number(event.target.value))}>{area.cars.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>
          </label>
        )}
        {moment(w.from, start, begin)}
        {moment(w.until, end, setEnd, start.slice(0, 10))}
        {wrong && <p className="error m-0" role="alert">{w.endFirst}</p>}
        {area.people.length > 1 && (
          <label className="field">
            <span>{w.forWhom}</span>
            <select value={person} onChange={(event) => setPerson(Number(event.target.value))}>{area.people.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>
          </label>
        )}
        <label className="field"><span>{t.common.note}</span><input value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} autoComplete="off" enterKeyHint="done" /></label>
        <button type="submit" className="button primary" disabled={busy || area.cars.length === 0}>{reservation ? t.common.save : w.reserve}</button>
      </form>
      {reservation && <div className="sheet-actions"><button type="button" className="button danger" disabled={busy} onClick={() => void cancel()}>{w.cancelReservation}</button></div>}
    </>
  );
}
