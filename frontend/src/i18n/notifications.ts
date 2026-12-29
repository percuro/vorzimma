import { ApiError, errorText } from '../lib/api';
import { PushError } from '../lib/push';
import { useI18n } from './context';

/** The message in the morning. A file of its own: it comes with the profile, not with the start of the app. */
const de = {
  title: 'Mitteilung am Morgen',
  question: 'Morgens lesen, was heute ansteht?',
  text: 'Einmal am Tag: deine Termine, Aufgaben, Training, Essen und das Auto. Ist nichts, kommt auch nichts.',
  nowhere: 'Aus',
  elsewhere: 'Nicht auf diesem Gerät',
  dailyAt: (hour: string) => `Täglich um ${hour} auf diesem Gerät`,
  thisDevice: 'Auf diesem Gerät',
  thisDeviceHint: 'Sie steht auch auf dem Sperrbildschirm. Beträge kommen darin nicht vor.',
  otherDevices: (n: number) => (n === 1 ? 'Ein anderes Gerät bekommt sie.' : `${n} andere Geräte bekommen sie.`),
  time: 'Uhrzeit',
  timeHint: 'Gilt für alle deine Geräte.',
  hour: (h: number) => `${String(h).padStart(2, '0')}:00`,
  machma: 'machma kann dich auch selbst an Aufgaben erinnern. Beides zugleich brauchst du nicht.',
  installFirst:
    'Auf iPhone und iPad gibt es Mitteilungen nur für die App auf dem Home-Bildschirm: im Teilen-Menü „Zum Home-Bildschirm“ wählen, die App von dort öffnen und hier einschalten.',
  unsupported: 'Dieser Browser kann keine Mitteilungen empfangen.',
  blocked: 'Mitteilungen sind für diese Seite blockiert. Erlaube sie in den Einstellungen des Browsers und versuche es dann nochmal.',
  noWorker: 'Die App ist auf diesem Gerät noch nicht vollständig geladen. Lade die Seite neu und versuche es nochmal.',
  test: 'Test senden',
  testSent: 'Gesendet – die Mitteilung sollte gleich erscheinen.',
  on: 'Eingeschaltet',
  off: 'Ausgeschaltet',
  errors: {
    push_disabled: 'Mitteilungen sind auf dieser Instanz ausgeschaltet.',
    push_service_unknown: 'Der Mitteilungsdienst dieses Browsers ist auf dieser Instanz nicht zugelassen.',
    push_subscription_invalid: 'Der Browser hat ungültige Schlüssel geliefert.',
    push_not_subscribed: 'Dieses Gerät bekommt noch keine Mitteilungen.',
  } as Record<string, string>,
};

const en: typeof de = {
  title: 'Morning notification',
  question: 'Read in the morning what is on today?',
  text: 'Once a day: your events, tasks, training, food and the car. If nothing is on, nothing comes.',
  nowhere: 'Off',
  elsewhere: 'Not on this device',
  dailyAt: (hour) => `Every day at ${hour} on this device`,
  thisDevice: 'On this device',
  thisDeviceHint: 'It is also on the lock screen. It never mentions amounts of money.',
  otherDevices: (n) => (n === 1 ? 'One other device receives it.' : `${n} other devices receive it.`),
  time: 'Time',
  timeHint: 'For all your devices.',
  hour: (h) => `${String(h).padStart(2, '0')}:00`,
  machma: 'machma can remind you of tasks itself, too. You do not need both.',
  installFirst:
    'On iPhone and iPad only the app on the home screen can receive notifications: choose “Add to Home Screen” in the share menu, open the app from there and switch them on here.',
  unsupported: 'This browser cannot receive notifications.',
  blocked: 'Notifications are blocked for this site. Allow them in the browser settings, then try again.',
  noWorker: 'The app has not fully loaded on this device yet. Reload the page and try again.',
  test: 'Send a test',
  testSent: 'Sent – the notification should appear shortly.',
  on: 'Switched on',
  off: 'Switched off',
  errors: {
    push_disabled: 'Notifications are switched off on this instance.',
    push_service_unknown: 'The notification service of this browser is not allowed on this instance.',
    push_subscription_invalid: 'The browser sent invalid keys.',
    push_not_subscribed: 'This device does not receive notifications yet.',
  },
};

export type NotificationWords = typeof de;
export const notificationWords = { de, en };

export const useNotificationsT = (): NotificationWords => notificationWords[useI18n().lang];

/** What went wrong, in the words of the sheet where it knows it. */
export function notificationProblem(error: unknown, n: NotificationWords): string {
  if (error instanceof PushError) return error.reason === 'denied' ? n.blocked : n.noWorker;
  return (error instanceof ApiError && error.code && n.errors[error.code]) || errorText(error);
}
