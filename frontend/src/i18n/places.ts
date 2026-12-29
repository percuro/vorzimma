import type { Adding } from '../lib/adding';
import type { AppKind } from '../lib/types';
import type { Topic } from '../lib/topics';
import { useI18n } from './context';

/**
 * Where things are, for the search: the pages of the apps and of the overview itself. A place has the name
 * it has there, and the other words people look for it with. `{g}` is the group or household the app opens
 * with; without one, the app opens on its first page. An app of an older version ignores the name of a sheet
 * it does not know and shows the page.
 */
export interface Place {
  /** The page and its open sheet; null: the first page of the app */
  at: string | null;
  /** The name, then other words for it */
  de: [string, string];
  en: [string, string];
  /** The overview has a form of its own for it */
  what?: Adding;
  /** What it is about, where the app has two topics */
  topic?: Topic;
}

type App = Exclude<AppKind, 'calendar'>;

/** What each app is about, in a word or two. */
export const appAbout: Record<App, { de: string; en: string }> = {
  kochma: { de: 'Essen und Einkauf', en: 'Food and shopping' },
  machma: { de: 'Aufgaben im Haushalt', en: 'Tasks in the household' },
  pomale: { de: 'Gewohnheiten', en: 'Habits' },
  fahrma: { de: 'Gemeinsames Auto', en: 'Shared car' },
  rennma: { de: 'Training', en: 'Training' },
  leistma: { de: 'Geld', en: 'Money' },
  teilma: { de: 'Geteilte Kosten', en: 'Shared costs' },
};

export const appPlaces: Record<App, Place[]> = {
  kochma: [
    { at: '/g/{g}/plan', de: ['Wochenplan', 'Essen Kochen Speiseplan Mahlzeiten Menü'], en: ['Week plan', 'food cooking meals menu'] },
    { at: '/g/{g}/plan', what: 'meal', de: ['Mahlzeit planen', 'Essen Kochen eintragen neu'], en: ['Plan a meal', 'food cooking add new'] },
    { at: '/g/{g}/recipes', de: ['Rezepte', 'Kochbuch Gerichte Kochen'], en: ['Recipes', 'cookbook dishes cooking'] },
    { at: '/g/{g}/recipes?open=add', de: ['Rezept hinzufügen', 'neues importieren Link Foto Kochbuch einlesen'], en: ['Add a recipe', 'new import link photo cookbook'] },
    { at: '/g/{g}/shopping', topic: 'shopping', de: ['Einkaufsliste', 'Einkaufen Supermarkt Lebensmittel'], en: ['Shopping list', 'supermarket groceries buy'] },
    { at: '/g/{g}/shopping', topic: 'shopping', what: 'shopping', de: ['Auf die Einkaufsliste setzen', 'Einkauf hinzufügen kaufen fehlt'], en: ['Put on the shopping list', 'add buy missing'] },
    { at: '/g/{g}/shopping/aisles', topic: 'shopping', de: ['Geschäfte und Abteilungen', 'Supermarkt Reihenfolge Laden Einkauf sortieren'], en: ['Shops and aisles', 'supermarket order store sort'] },
    { at: '/g/{g}/shopping/staples', topic: 'shopping', de: ['Feste Einkäufe', 'regelmäßig kaufen jede Woche automatisch Milch Brot'], en: ['Bought regularly', 'every week automatic staples milk bread'] },
    { at: '/g/{g}/pantry', de: ['Vorrat', 'Kühlschrank Gefrierfach Speisekammer Ablaufdatum haltbar Mindesthaltbarkeit'], en: ['Pantry', 'fridge freezer larder expiry best before'] },
    { at: '/g/{g}/pantry/inventory', de: ['Inventur', 'Vorrat zählen Bestand'], en: ['Stocktaking', 'pantry count inventory'] },
    { at: '/g/{g}/pantry/places', de: ['Lagerorte', 'Vorrat Kühlschrank Gefrierfach Keller'], en: ['Storage places', 'pantry fridge freezer cellar'] },
    { at: '/g/{g}/household/eaters', de: ['Wer isst mit', 'Portionen Allergie vegetarisch vegan Unverträglichkeit Gäste'], en: ['Who eats with us', 'servings portions allergy vegetarian vegan intolerance guests'] },
    { at: '/g/{g}/household/kitchen', de: ['Produkte und Einheiten', 'Zutaten Mengen Gramm'], en: ['Products and units', 'ingredients amounts grams'] },
    { at: '/g/{g}/household?open=budget', de: ['Was darf eine Woche kosten?', 'Budget Kosten Preise Lebensmittel'], en: ['What may a week cost?', 'budget costs prices groceries'] },
    { at: '/profile?open=notifications', de: ['Mitteilungen', 'erinnern Erinnerung Push Handy'], en: ['Notifications', 'remind reminder push phone'] },
  ],
  machma: [
    { at: '/g/{g}/tasks/new', what: 'task', de: ['Neue Aufgabe', 'hinzufügen eintragen Todo Putzen Müll'], en: ['New task', 'add todo chore cleaning bin'] },
    { at: '/g/{g}/lists', de: ['Listen', 'Aufgaben Todo Haushalt Putzplan'], en: ['Lists', 'tasks todo chores cleaning'] },
    { at: '/g/{g}/distribution', de: ['Verteilung', 'Aufgaben wer macht wie viel gerecht fair'], en: ['Distribution', 'tasks who does how much fair share'] },
    { at: '/g/{g}/household', de: ['Haushalt', 'Aufgaben Personen Mitglieder einladen Einladung'], en: ['Household', 'tasks people members invite invitation'] },
    { at: '/g/{g}/household?open=away', de: ['Abwesenheit', 'Urlaub Reise Aufgaben Pause'], en: ['Away', 'holiday vacation travel tasks pause'] },
    { at: '/profile?open=calendar', de: ['Aufgaben im Kalender', 'iCal Google Apple abonnieren Abo'], en: ['Tasks in the calendar', 'ical google apple subscribe'] },
    { at: '/profile?open=notifications', de: ['Mitteilungen', 'erinnern Erinnerung Push Handy'], en: ['Notifications', 'remind reminder push phone'] },
  ],
  pomale: [
    { at: '/habits?open=new', de: ['Neue Gewohnheit', 'hinzufügen anlegen Ziel'], en: ['New habit', 'add create goal'] },
    { at: '/habits', de: ['Gewohnheiten', 'Ziele ändern bearbeiten'], en: ['Habits', 'goals change edit'] },
    { at: '/week', de: ['Woche', 'Gewohnheiten nachtragen gestern vergessen'], en: ['Week', 'habits yesterday forgotten catch up'] },
    { at: '/history', de: ['Verlauf', 'Gewohnheiten Statistik Auswertung'], en: ['History', 'habits statistics'] },
    { at: '/habits?open=pauses', de: ['Pausen', 'Gewohnheiten Urlaub krank aussetzen'], en: ['Pauses', 'habits holiday vacation ill suspend'] },
    { at: '/account?open=reminders', de: ['Erinnerungen', 'Gewohnheiten erinnern Mitteilungen Push Handy'], en: ['Reminders', 'habits remind notifications push phone'] },
  ],
  fahrma: [
    { at: '/g/{g}/trip/new', de: ['Fahrt eintragen', 'Kilometerstand Tacho Kilometer km gefahren'], en: ['Enter a trip', 'mileage odometer kilometres km driven'] },
    { at: '/g/{g}/fuel/new', de: ['Tanken eintragen', 'Tankbeleg Benzin Diesel laden Strom Liter'], en: ['Enter fuel', 'petrol gas diesel charging litres receipt'] },
    { at: '/g/{g}/expense/new', de: ['Kosten für das Auto', 'Werkstatt Service Reifen Vignette Maut Parken Waschen Reparatur'], en: ['Costs of the car', 'garage service tyres toll parking wash repair'] },
    { at: '/g/{g}/reservation/new', what: 'reservation', de: ['Auto reservieren', 'Reservierung brauchen ausleihen buchen'], en: ['Reserve the car', 'reservation need borrow book'] },
    { at: '/g/{g}/calendar', de: ['Reservierungen', 'Auto Kalender frei wann wer'], en: ['Reservations', 'car calendar free when who'] },
    { at: '/g/{g}/history', de: ['Fahrtenbuch', 'Verlauf Fahrten Tanken Kosten Auto'], en: ['Trips and costs', 'history log fuel car'] },
    { at: '/g/{g}/settlement', de: ['Abrechnung', 'Auto Schulden bezahlen wer schuldet überweisen'], en: ['Settle up', 'car debts pay owe transfer'] },
    { at: '/g/{g}/stats', de: ['Statistik zum Auto', 'Verbrauch Kosten je Kilometer Liter'], en: ['Statistics of the car', 'consumption cost per kilometre litres'] },
    { at: '/g/{g}/group', de: ['Autos und Termine', 'Pickerl TÜV Versicherung Service Gruppe Personen einladen Einladung'], en: ['Cars and dates', 'inspection insurance service group people invite invitation'] },
    { at: '/profile?open=payout', de: ['Zahlungsdaten', 'IBAN PayPal Bank Auto'], en: ['Payment details', 'iban paypal bank car'] },
    { at: '/profile?open=notifications', de: ['Mitteilungen', 'erinnern Erinnerung Push Handy'], en: ['Notifications', 'remind reminder push phone'] },
  ],
  rennma: [
    { at: '/plan', de: ['Trainingsplan', 'Laufen Rad Wettkampf Rennen eintragen Einheiten'], en: ['Training plan', 'running cycling race sessions'] },
    { at: '/plan/setup', de: ['Ziel und Training', 'Marathon Wettkampf Trainingstage ändern'], en: ['Goal and training', 'marathon race training days change'] },
    { at: '/plan/review', de: ['Rückblick', 'Trainingswoche Auswertung'], en: ['Review', 'training week'] },
    { at: '/history', de: ['Trainings', 'Verlauf Läufe Aktivitäten Statistik'], en: ['Workouts', 'history runs activities statistics'] },
    { at: '/recovery', de: ['Erholung', 'Schlaf HRV Puls Bereitschaft Belastung'], en: ['Recovery', 'sleep hrv heart rate readiness load'] },
    { at: '/?open=ill', de: ['Ich bin krank', 'Erkältung Training Pause aussetzen'], en: ['I am ill', 'sick cold training pause'] },
    { at: '/?open=injured', de: ['Ich bin verletzt', 'Verletzung Schmerzen Training Pause'], en: ['I am injured', 'injury pain training pause'] },
    { at: '/?open=vacation', de: ['Ich habe Urlaub', 'Reise Training Pause'], en: ['I am on holiday', 'vacation travel training pause'] },
    { at: '/profile?open=garmin', de: ['Garmin', 'Uhr verbinden synchronisieren'], en: ['Garmin', 'watch connect sync'] },
    { at: '/profile?open=notifications', de: ['Mitteilungen', 'erinnern Erinnerung Push Handy'], en: ['Notifications', 'remind reminder push phone'] },
  ],
  leistma: [
    { at: '/bookings', de: ['Buchungen', 'Umsätze Bank Ausgaben Einnahmen'], en: ['Bookings', 'transactions bank spending income'] },
    { at: '/bookings?open=new', de: ['Buchung von Hand', 'neue eintragen Bargeld Ausgabe'], en: ['Booking by hand', 'new add cash spending'] },
    { at: '/bookings?open=file', de: ['Neue Datei einlesen', 'CSV Bank Kontoauszug importieren'], en: ['Read in a new file', 'csv bank statement import'] },
    { at: '/bookings?open=categories', de: ['Kategorien', 'Buchungen zuordnen Lebensmittel'], en: ['Categories', 'bookings sort groceries'] },
    { at: '/bookings?open=rules', de: ['Regeln', 'Buchungen automatisch zuordnen'], en: ['Rules', 'bookings automatic sort'] },
    { at: '/fixed', de: ['Fixkosten', 'Verträge Miete Strom Versicherung Abos Kündigung'], en: ['Fixed costs', 'contracts rent electricity insurance subscriptions cancel'] },
    { at: '/fixed?open=new', de: ['Neuer Vertrag', 'Fixkosten Abo Miete hinzufügen'], en: ['New contract', 'fixed costs subscription rent add'] },
    { at: '/wealth', de: ['Vermögen', 'Sparen Depot Kredit Bankstand Guthaben'], en: ['Wealth', 'savings portfolio loan balance'] },
    { at: '/pension', de: ['Vorsorge', 'Rente Pension Alter'], en: ['Pension', 'retirement age'] },
    { at: '/?open=free', de: ['Was ist noch frei?', 'Budget Geld übrig Monat ausgeben'], en: ['What is left?', 'budget money month spend'] },
    { at: '/?open=emergency', de: ['Notgroschen', 'Rücklage Reserve Sparen'], en: ['Emergency fund', 'reserve savings'] },
    { at: '/profile?open=notifications', de: ['Mitteilungen', 'erinnern Erinnerung Push Handy'], en: ['Notifications', 'remind reminder push phone'] },
  ],
  teilma: [
    { at: '/?open=add', what: 'expense', de: ['Neue Ausgabe', 'teilen aufteilen ausgelegt bezahlt Restaurant'], en: ['New expense', 'split share paid restaurant'] },
    { at: null, de: ['Geteilte Kosten', 'Ausgaben Schulden wer schuldet begleichen ausgleichen Salden'], en: ['Shared costs', 'expenses debts owe settle up balances'] },
    { at: '/?open=group', de: ['Neue Gruppe', 'Reise Urlaub WG Kosten teilen'], en: ['New group', 'trip holiday flat share costs'] },
    { at: '/profile?open=payout', de: ['Zahlungsdaten', 'IBAN PayPal Bank'], en: ['Payment details', 'iban paypal bank'] },
    { at: '/profile?open=notifications', de: ['Mitteilungen', 'erinnern Erinnerung Push Handy'], en: ['Notifications', 'remind reminder push phone'] },
  ],
};

/** The overview's own pages. `kinds`: only with one of these apps; `admin`: only for the administration. */
export interface OwnPlace extends Place {
  at: string;
  kinds?: AppKind[];
  admin?: boolean;
}

export const ownPlaces: OwnPlace[] = [
  { at: '/', de: ['Heute', 'Start Übersicht Tag'], en: ['Today', 'start overview day'] },
  { at: '/calendar', topic: 'calendar', de: ['Kalender', 'Woche Termine'], en: ['Calendar', 'week appointments events'] },
  { at: '/calendar?view=month', topic: 'calendar', de: ['Monat', 'Kalender Termine Übersicht'], en: ['Month', 'calendar appointments events'] },
  { at: '/tasks', topic: 'chores', kinds: ['machma', 'pomale'], de: ['Aufgaben', 'Todo Gewohnheiten abhaken erledigen'], en: ['To do', 'tasks habits tick off done'] },
  { at: '/areas', de: ['Bereiche', 'Apps öffnen alle'], en: ['Areas', 'apps open all'] },
  { at: '/areas/food', topic: 'food', kinds: ['kochma'], de: ['Essen', 'Wochenplan Kochen'], en: ['Food', 'week plan cooking'] },
  { at: '/areas/car', topic: 'car', kinds: ['fahrma'], de: ['Auto', 'frei Reservierung Schlüssel'], en: ['Car', 'free reservation key'] },
  { at: '/areas/money', topic: 'money', kinds: ['leistma', 'teilma'], de: ['Geld', 'Finanzen Budget Kosten'], en: ['Money', 'finances budget costs'] },
  { at: '/areas/training', topic: 'training', kinds: ['rennma'], de: ['Training', 'Sport Laufen'], en: ['Training', 'sport running'] },
  { at: '/galaxy', topic: 'training', kinds: ['rennma'], de: ['Trainings-Galaxie', 'Läufe Sterne'], en: ['Training galaxy', 'runs stars'] },
  { at: '/profile', de: ['Apps verbinden', 'Profil Verbindung Schlüssel hinzufügen'], en: ['Connect apps', 'profile connection key add'] },
  { at: '/profile?open=appearance', de: ['Darstellung', 'hell dunkel Dunkelmodus Farbe Schrift Design'], en: ['Appearance', 'light dark mode colour font theme'] },
  { at: '/profile?open=backdrop', de: ['Hintergrund', 'Bild Berge Landschaft'], en: ['Background', 'picture mountains landscape'] },
  { at: '/profile?open=notifications', de: ['Mitteilung am Morgen', 'Benachrichtigungen Erinnerung Push Handy'], en: ['Morning notification', 'reminder push alert phone'] },
  { at: '/profile?open=language', de: ['Sprache', 'Deutsch Englisch'], en: ['Language', 'German English'] },
  { at: '/profile?open=name', de: ['Dein Name', 'Profil ändern Benutzername'], en: ['Your name', 'profile change username'] },
  { at: '/profile?open=amounts', kinds: ['leistma', 'teilma'], de: ['Beträge ausblenden', 'Geld verstecken verbergen'], en: ['Hide amounts', 'money conceal'] },
  { at: '/profile?open=email', de: ['E-Mail', 'Adresse Post'], en: ['E-mail', 'address mail'] },
  { at: '/profile?open=password', de: ['Passwort', 'ändern Anmeldung Sicherheit'], en: ['Password', 'change login security'] },
  { at: '/profile?open=devices', de: ['Geräte', 'angemeldet Handy Sitzung abmelden Sicherheit'], en: ['Devices', 'logged in phone session log out security'] },
  { at: '/profile?open=data', de: ['Deine Daten', 'Export herunterladen Sicherung'], en: ['Your data', 'export download backup'] },
  { at: '/admin?open=invite', admin: true, de: ['Person einladen', 'Einladung neue Link Familie Verwaltung'], en: ['Invite a person', 'invitation new link family administration'] },
  { at: '/admin?open=add', admin: true, de: ['App hinzufügen', 'neue Kalender iCal verbinden Verwaltung'], en: ['Add an app', 'new calendar ical connect administration'] },
  { at: '/admin?open=order', admin: true, de: ['Reihenfolge der Apps', 'sortieren Verwaltung'], en: ['Order of the apps', 'sort administration'] },
  { at: '/admin?open=wall', admin: true, de: ['Wand-Anzeige', 'Tablet Bildschirm Küche Verwaltung'], en: ['Wall display', 'tablet screen kitchen administration'] },
  { at: '/admin', admin: true, de: ['Verwaltung der Instanz', 'Admin Personen Apps Einstellungen'], en: ['Administration', 'admin people apps settings'] },
];

const de = {
  open: 'Suchen',
  title: 'Was suchst du?',
  label: 'Seite, Funktion oder Termin',
  hint: 'Zum Beispiel „Kilometerstand“, „Vorrat“ oder „Einladung“. Gefunden werden Seiten und Funktionen aller Apps und was in den nächsten Wochen ansteht.',
  none: 'Dazu gibt es hier nichts. Durchsucht werden Seiten, Funktionen und was in den nächsten Wochen ansteht, nicht der Inhalt der Apps.',
  found: (n: number) => (n === 1 ? '1 Treffer' : `${n} Treffer`),
  here: 'hier eintragen',
};

const en: typeof de = {
  open: 'Search',
  title: 'What are you looking for?',
  label: 'Page, function or appointment',
  hint: 'For example “mileage”, “pantry” or “invitation”. It finds the pages and functions of all apps and what is on in the next weeks.',
  none: 'There is nothing about that here. It searches pages, functions and what is on in the next weeks, not what is inside the apps.',
  found: (n: number) => (n === 1 ? '1 result' : `${n} results`),
  here: 'enter it here',
};

export const searchWords = { de, en };
export const useSearchT = (): typeof de => searchWords[useI18n().lang];
