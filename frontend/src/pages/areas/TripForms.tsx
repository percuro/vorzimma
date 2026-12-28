import { useState, type FormEvent } from 'react';
import type { TodaySource } from '../../lib/types';
import type { CarArea, DriveCar } from '../../lib/areaTypes';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { useAreaWrite } from '../../hooks/useArea';
import { useFormat } from '../../hooks/useFormat';
import { useOnce } from '../../hooks/useOnce';
import { useSending } from '../../hooks/useSending';
import { Picks } from '../../components/Picks';
import { Sheet } from '../../components/Sheet';
import { joined } from '../../lib/dayItems';

const MOST_KM = 5_000_000;

/** Off with the car: what the odometer says and who is in it. The rest follows when it is back. */
export function SetOffForm({ source, car, area, onClose }: { source: TodaySource; car: DriveCar; area: CarArea; onClose: () => void }) {
  const t = useT();
  const w = useAreaT();
  const withOnce = useOnce();
  const write = useAreaWrite(source);
  const [busy, send] = useSending(onClose);
  const [km, setKm] = useState(String(car.last_km));
  const [date, setDate] = useState(area.today);
  const [people, setPeople] = useState(() => area.people.filter((entry) => entry.me).map((entry) => entry.id));
  const [note, setNote] = useState('');
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (people.length === 0) return;
    void send(() => write('POST', 'trips', withOnce({ car_id: car.id, date, start_km: Number(km), people, note: note.trim() || null }), w.haveTrip));
  };
  return (
    <Sheet name={w.setOff} title={car.name} fields onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label className="field"><span>{w.startKm}</span><input type="number" inputMode="numeric" min={0} max={MOST_KM} value={km} onChange={(event) => setKm(event.target.value)} required /></label>
        {area.people.length > 1 && <Picks label={w.rides} hint={w.ridesHint} options={area.people} chosen={people} onChange={setPeople} />}
        <label className="field"><span>{w.day}</span><input type="date" value={date} max={area.today} onChange={(event) => setDate(event.target.value)} required /></label>
        <label className="field"><span>{t.common.note}</span><input value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} autoComplete="off" enterKeyHint="done" /></label>
        <button type="submit" className="button primary" disabled={busy || people.length === 0}>{w.setOff}</button>
      </form>
    </Sheet>
  );
}

/** Back with the car: only the odometer is missing. */
export function FinishForm({ source, car, trip, onClose }: { source: TodaySource; car: DriveCar; trip: NonNullable<DriveCar['open_trip']>; onClose: () => void }) {
  const t = useT();
  const w = useAreaT();
  const f = useFormat();
  const withOnce = useOnce();
  const write = useAreaWrite(source);
  const [busy, send] = useSending(onClose);
  const [km, setKm] = useState('');
  const driven = km === '' ? null : Number(km) - trip.start_km;
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (driven === null || driven < 0) return;
    void send(() => write('POST', `trips/${trip.id}/finish`, withOnce({ end_km: Number(km) }), w.tripDone(car.name)));
  };
  return (
    <Sheet name={w.finishTrip} title={car.name} text={joined([trip.mine ? t.today.you : trip.name, t.today.since(f.short(trip.date)), t.today.fromKm(f.number(trip.start_km))])} fields onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label className="field">
          <span>{w.endKm}</span>
          <input type="number" inputMode="numeric" min={trip.start_km} max={MOST_KM} value={km} onChange={(event) => setKm(event.target.value)} enterKeyHint="done" required />
          <span className="hint">{driven !== null && driven >= 0 ? w.driven(f.number(driven)) : w.tooFew(f.number(trip.start_km))}</span>
        </label>
        <button type="submit" className="button primary" disabled={busy}>{w.finishTrip}</button>
      </form>
    </Sheet>
  );
}
