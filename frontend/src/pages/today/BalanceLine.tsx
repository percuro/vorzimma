import type { CarToday } from '../../lib/types';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';

/** What the person gets back for the car, or still pays. */
export function BalanceLine({ balance }: { balance: CarToday['balance'] }) {
  const t = useT();
  const f = useFormat();
  if (!balance) return null;
  if (balance.cents === 0) return <span>{t.today.balance.even}</span>;
  const owes = balance.cents < 0;
  return <span><b className="num">{owes ? '−' : '+'}{f.money(balance.cents, balance.currency)}</b> {owes ? t.today.balance.pay : t.today.balance.get}</span>;
}
