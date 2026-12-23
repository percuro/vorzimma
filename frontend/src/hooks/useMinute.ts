import { useEffect, useState } from 'react';

const now = () => new Date().getHours() * 60 + new Date().getMinutes();

/** The minute of the day on this device; keeps up while the page is open, also after the phone was away. */
export function useMinute(): number {
  const [minute, setMinute] = useState(now);
  useEffect(() => {
    const look = () => setMinute(now());
    const timer = window.setInterval(look, 20_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return minute;
}
