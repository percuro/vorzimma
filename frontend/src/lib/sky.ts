/** The sky of the hour: it lights the whole page (styles/light.css, [data-sky]). */
export type Sky = 'morning' | 'day' | 'evening' | 'night';

export function skyAt(hour: number): Sky {
  if (hour < 5 || hour >= 21) return 'night';
  return hour < 11 ? 'morning' : hour < 17 ? 'day' : 'evening';
}

/** Sets the sky on the page now, and again when the hour has changed. */
export function startSky() {
  const set = () => {
    document.documentElement.dataset.sky = skyAt(new Date().getHours());
  };
  set();
  window.setInterval(set, 5 * 60_000);
  document.addEventListener('visibilitychange', set);
}
