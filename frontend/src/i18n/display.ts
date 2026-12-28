import { useI18n } from './context';

/** The words of the screen on the wall, for the administration that sets it up and for the screen itself. */
const de = {
  // --- The administration
  title: 'Anzeigen an der Wand',
  one: 'Anzeige an der Wand',
  add: 'Anzeige hinzufügen',
  addShort: 'Hinzufügen',
  addTitle: 'Eine Anzeige für die Wand',
  intro:
    'Ein Tablet oder ein Bildschirm zeigt dann ohne Anmeldung, was ansteht: Essen, Aufgaben und Termine, so wie du sie siehst. Ändern lässt sich dort nichts.',
  none: 'Ein Tablet in der Küche kann ohne Anmeldung zeigen, was ansteht.',
  name: 'Wo hängt sie?',
  create: 'Link erstellen',
  ready: (until: string) => `Öffne diesen Link auf dem Gerät an der Wand. Er gilt für ein Gerät und bis ${until}.`,
  link: 'Link für das Gerät',
  byHand: (address: string) => `Oder öffne dort ${address} und tippe diesen Code ein:`,
  waiting: 'Wartet auf ein Gerät',
  seen: (when: string) => `Zuletzt gesehen am ${when}`,
  empty: 'bleibt leer',
  device: 'Gerät',
  noDevice: 'noch keines',
  lastSeen: 'Zuletzt gesehen',
  readsAs: 'Zeigt, was',
  sees: (name: string) => `${name} sieht`,
  inactive: (name: string) => `Der Zugang von ${name} ist deaktiviert, darum zeigt sie nichts. Mit einem neuen Link zeigt sie, was du siehst.`,
  newCode: 'Neuer Link',
  newCodeHint: 'Ein neuer Link ist für ein anderes Gerät. Sobald es ihn öffnet, zeigt das bisherige nichts mehr.',
  remove: 'Anzeige entfernen',
  confirmRemove: (name: string) => `Anzeige „${name}“ entfernen? Das Gerät zeigt dann nichts mehr.`,
  confirm: 'Entfernen',
  removed: (name: string) => `Die Anzeige „${name}“ ist entfernt`,

  // --- The device, before it is let in
  openTitle: 'Anzeige für die Wand',
  openText: 'Dieses Gerät zeigt dann ohne Anmeldung, was ansteht: Essen, Aufgaben und Termine.',
  openHere: 'Auf diesem Gerät anzeigen',
  code: 'Code',
  codeHint: 'Den Code zeigt die Verwaltung unter „Anzeigen an der Wand“.',

  // --- The wall
  nothing: { food: 'Nichts geplant', chores: 'Nichts zu tun', calendar: 'Keine Termine' },
  noDay: 'Zu diesem Tag gibt es noch keinen Stand.',
  ahead: 'Die nächsten Tage',
  tomorrow: 'Morgen',
  more: (n: number) => (n === 1 ? 'und 1 weiteres' : `und ${n} weitere`),
  done: 'erledigt',
  asOf: (time: string) => `Stand: ${time}`,
  silent: (names: string) => `Keine Antwort von ${names}`,
};

const en: DisplayMessages = {
  title: 'Displays on the wall',
  one: 'Display on the wall',
  add: 'Add a display',
  addShort: 'Add',
  addTitle: 'A display for the wall',
  intro:
    'A tablet or a screen then shows what is on without anyone logging in: meals, tasks and appointments, the way you see them. Nothing can be changed there.',
  none: 'A tablet in the kitchen can show what is on without anyone logging in.',
  name: 'Where does it hang?',
  create: 'Create link',
  ready: (until: string) => `Open this link on the device on the wall. It is good for one device and until ${until}.`,
  link: 'Link for the device',
  byHand: (address: string) => `Or open ${address} there and type in this code:`,
  waiting: 'Waiting for a device',
  seen: (when: string) => `Last seen ${when}`,
  empty: 'stays empty',
  device: 'Device',
  noDevice: 'none yet',
  lastSeen: 'Last seen',
  readsAs: 'Shows what',
  sees: (name: string) => `${name} sees`,
  inactive: (name: string) => `The account of ${name} is deactivated, so it shows nothing. With a new link it shows what you see.`,
  newCode: 'New link',
  newCodeHint: 'A new link is for another device. As soon as that one opens it, the one before shows nothing any more.',
  remove: 'Remove display',
  confirmRemove: (name: string) => `Remove the display “${name}”? The device then shows nothing any more.`,
  confirm: 'Remove',
  removed: (name: string) => `The display “${name}” is removed`,

  openTitle: 'Display for the wall',
  openText: 'This device then shows what is on without anyone logging in: meals, tasks and appointments.',
  openHere: 'Show on this device',
  code: 'Code',
  codeHint: 'The administration shows the code under “Displays on the wall”.',

  nothing: { food: 'Nothing planned', chores: 'Nothing to do', calendar: 'No appointments' },
  noDay: 'There is nothing known about this day yet.',
  ahead: 'The next days',
  tomorrow: 'Tomorrow',
  more: (n: number) => `and ${n} more`,
  done: 'done',
  asOf: (time: string) => `As of ${time}`,
  silent: (names: string) => `No answer from ${names}`,
};

export type DisplayMessages = typeof de;
export const displayWords = { de, en };

export const useDisplayT = (): DisplayMessages => displayWords[useI18n().lang];
