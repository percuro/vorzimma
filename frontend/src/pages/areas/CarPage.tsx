import { useState } from 'react';
import type { CarToday, TodaySource } from '../../lib/types';
import type { CarArea, DriveCar, Reservation } from '../../lib/areaTypes';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { allows, useArea } from '../../hooks/useArea';
import { useAreaSource } from '../../hooks/useAreaSource';
import { useFormat } from '../../hooks/useFormat';
import { useMoments } from '../../hooks/useMoments';
import { Badge } from '../../components/Badge';
import { ChevronRightIcon, PlusIcon } from '../../components/Icons';
import { queryState } from '../../components/queryState';
import { clockNow } from '../../lib/dates';
import { joined } from '../../lib/dayItems';
import { LinkRow, OpenApp } from '../today/AppLinks';
import { BalanceLine } from '../today/BalanceLine';
import { Lanes } from '../today/Lanes';
import { carLine } from '../today/lines';
import { ReservationForm } from './ReservationForm';
import { AreaHead, ConnectHint } from './shared';
import { FinishForm, SetOffForm } from './TripForms';
import '../../styles/areas.css';

/** The household's car: who has it, who wants it, off with it and back again. */
export function CarPage() {
  const w = useAreaT();
  const { title, source, day, state } = useAreaSource('fahrma', w.car);
  if (state !== null) return <><AreaHead title={title} />{state}</>;
  if (allows(source, 'drive')) return <Cars title={title} source={source} day={day} />;
  return (
    <>
      <AreaHead title={title} />
      {source.car && <CarDay source={source} car={source.car} day={day} />}
      <ConnectHint source={source}>{w.connectCar}</ConnectHint>
      <OpenApp source={source} />
    </>
  );
}

const Balance = ({ car }: { car: CarToday | null }) => (car?.balance ? <p className="foot"><BalanceLine balance={car.balance} /></p> : null);

/** With a key that only reads: today and tomorrow, each entry leads into fahrma. */
function CarDay({ source, car, day }: { source: TodaySource; car: CarToday; day: string }) {
  const t = useT();
  const f = useFormat();
  const { span } = useMoments(day);
  const more = car.reservations_count - car.reservations.length;
  return (
    <>
      <p className="txt says">{carLine(car, day, t, f)}</p>
      <div className="lanes"><Lanes car={car} day={day} /></div>
      {car.open_trips.length + car.reservations.length > 0 ? (
        <ul className="group">
          {car.open_trips.map((trip, index) => (
            <LinkRow key={`t${index}`} source={source} path={trip.path}>
              <Badge topic="car" />
              <span className="main"><span className="title">{t.today.tripOpen}</span><span className="meta">{joined([trip.car, trip.mine ? t.today.you : trip.name, t.today.fromKm(f.number(trip.start_km))])}</span></span>
              <span className="tail">{t.today.since(f.short(trip.date))}</span>
            </LinkRow>
          ))}
          {car.reservations.map((reservation, index) => (
            <LinkRow key={`r${index}`} source={source} path={reservation.path}>
              <Badge topic="car" />
              <span className="main"><span className="title">{span(reservation.starts_at, reservation.ends_at)}</span><span className="meta">{joined([reservation.car, !reservation.mine && reservation.name])}</span></span>
              {reservation.mine && <span className="badge info">{t.today.you}</span>}
            </LinkRow>
          ))}
        </ul>
      ) : <p className="foot">{t.today.noReservations}</p>}
      {more > 0 && <p className="foot">{t.today.moreReservations(more)}</p>}
      <Balance car={car} />
    </>
  );
}

type Open = { what: 'off' | 'finish'; car: DriveCar } | { what: 'reserve'; reservation?: Reservation } | null;

function Cars({ title, source, day }: { title: string; source: TodaySource; day: string }) {
  const t = useT();
  const w = useAreaT();
  const { span } = useMoments(day);
  const area = useArea<CarArea>(source, 'car');
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const waiting = queryState([area], area.data !== undefined);
  if (waiting) return <><AreaHead title={title} />{waiting}</>;
  const { cars, people, reservations } = area.data!;
  const me = people.find((entry) => entry.me)?.id;
  const nameOf = (id: number) => (id === me ? t.today.you : (people.find((entry) => entry.id === id)?.name ?? ''));
  return (
    <>
      <AreaHead title={title} />
      <ul className="group">
        {cars.map((car) => <Car key={car.id} car={car} day={day} reservations={reservations} me={me} nameOf={nameOf} onOpen={(what) => setOpen({ what, car })} />)}
      </ul>
      {source.car && <div className="lanes"><Lanes car={source.car} day={day} /></div>}
      <section aria-labelledby="reservations-title">
        <div className="label-row">
          <h2 className="label" id="reservations-title">{w.reservations}</h2>
          {cars.length > 0 && <button type="button" className="button small quiet" onClick={() => setOpen({ what: 'reserve' })}><PlusIcon />{w.reserve}</button>}
        </div>
        {reservations.length > 0 ? (
          <ul className="group">
            {reservations.map((reservation) => {
              const content = (
                <>
                  <Badge topic="car" />
                  <span className="main">
                    <span className="title">{span(reservation.starts_at, reservation.ends_at)}</span>
                    <span className="meta">{joined([cars.length > 1 && cars.find((car) => car.id === reservation.car_id)?.name, nameOf(reservation.user_id), reservation.note])}</span>
                  </span>
                </>
              );
              // fahrma leaves a reservation to whom it is for and to who made it
              return reservation.user_id === me || reservation.created_by === me
                ? <li key={reservation.id}><button type="button" className="row" onClick={() => setOpen({ what: 'reserve', reservation })}>{content}<ChevronRightIcon /></button></li>
                : <li key={reservation.id} className="row">{content}</li>;
            })}
          </ul>
        ) : <p className="empty">{t.today.noReservations}</p>}
      </section>
      <Balance car={source.car} />
      <OpenApp source={source} />
      {open?.what === 'off' && <SetOffForm source={source} car={open.car} area={area.data!} onClose={close} />}
      {open?.what === 'finish' && open.car.open_trip && <FinishForm source={source} car={open.car} trip={open.car.open_trip} onClose={close} />}
      {open?.what === 'reserve' && <ReservationForm source={source} reservation={open.reservation} onClose={close} />}
    </>
  );
}

/** A car as it stands: on the road, someone's just now, or ready. */
function Car({ car, day, reservations, me, nameOf, onOpen }: { car: DriveCar; day: string; reservations: Reservation[]; me?: number; nameOf: (id: number) => string; onOpen: (what: 'off' | 'finish') => void }) {
  const t = useT();
  const w = useAreaT();
  const f = useFormat();
  const { at } = useMoments(day);
  const trip = car.open_trip;
  const now = `${day}T${clockNow()}`;
  const taken = reservations.find((entry) => entry.car_id === car.id && entry.starts_at.slice(0, 16) <= now && now < entry.ends_at.slice(0, 16));
  const state = trip
    ? joined([w.onTheWay, trip.mine ? t.today.you : trip.name, t.today.since(f.short(trip.date)), t.today.fromKm(f.number(trip.start_km))])
    : joined([!taken ? w.ready : taken.user_id === me ? t.launcher.reservedUntil(at(taken.ends_at)) : w.reservedNow(nameOf(taken.user_id), at(taken.ends_at)), w.km(f.number(car.last_km))]);
  return (
    <li className="row">
      <Badge topic="car" />
      <span className="main"><span className="title">{car.name}</span><span className="meta">{state}</span></span>
      {trip
        ? <button type="button" className="button small primary" onClick={() => onOpen('finish')}>{w.finishTrip}</button>
        : <button type="button" className="button small primary" aria-label={w.setOffWith(car.name)} onClick={() => onOpen('off')}>{w.setOff}</button>}
    </li>
  );
}
