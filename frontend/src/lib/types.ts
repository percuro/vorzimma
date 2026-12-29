/** The picture behind Today (lib/scenes.ts) */
export type Backdrop = 'mountains' | 'lake' | 'forest' | 'dunes' | 'city' | 'sky';

export interface Me {
  id: number;
  username: string;
  display_name: string;
  locale: 'de' | 'en' | null;
  backdrop: Backdrop;
  /** Today and the list of apps then show no amounts of money */
  hide_amounts: boolean;
  role: 'admin' | 'user';
  /** Confirmed address, and one waiting for confirmation */
  email: string | null;
  email_pending: string | null;

  today: string;
  timezone: string;
  /** false: logs in through the OIDC provider only */
  has_password: boolean;
  oidc?: OidcLink | null;
}

/** The account's link to the OIDC provider, as the provider last described it */
export interface OidcLink {
  email: string | null;
  preferred_username: string | null;
  linked_at: string;
}

export interface Meta {
  version: string;
  registration: 'invite' | 'open';
  setup_needed: boolean;
  links: { imprint_url: string | null; privacy_url: string | null; terms_url: string | null };
  /** E-mail is set up: forgotten password, addresses, links by mail */
  mail: boolean;
  /** Passwords can be used */
  password_login: boolean;
  /** Login through an OIDC provider; null = not set up. label: name on the button */
  oidc: { label: string | null } | null;
  /** Other apps can log people in with their account here (LOGIN_PROVIDER) */
  login_provider: boolean;
  /** The key a browser subscribes with; null: this instance sends no notifications */
  vapid_public_key: string | null;
}

/** The message in the morning: when it comes, and which devices of the account get it. */
export interface NotificationsState {
  hour: number;
  this_device: boolean;
  devices: number;
}

export interface DeviceSession {
  id: number;
  created_at: string;
  last_seen_at: string | null;
  device: string | null;
  current: boolean;
  /** How the session was started */
  auth_method: 'password' | 'oidc';
}

export interface AdminUser {
  id: number;
  username: string;
  display_name: string;
  email: string | null;
  role: 'admin' | 'user';
  is_active: boolean;
  created_at: string;
  last_seen_at: string | null;
  /** false = logs in through the OIDC provider only */
  has_password: boolean;
  oidc_linked: boolean;
}

export interface InvitationCreated {
  id: number;
  purpose: 'signup' | 'password_reset';
  url: string;
  expires_at: string;
  email_sent: boolean;
}

export interface InvitationRead {
  id: number;
  purpose: 'signup' | 'password_reset';
  role: 'admin' | 'user' | null;
  note: string | null;
  email: string | null;
  target_username: string | null;
  created_by_username: string | null;
  created_at: string;
  expires_at: string;
  /** The names of the apps that come with it */
  apps: string[];
}

/** An app an invitation can bring along, once the admin who asks has allowed that in the app */
export interface InvitableApp {
  source_id: number;
  kind: AppKind;
  name: string;
  allowed: boolean;
  /** The household there that the person gets into */
  group_name: string | null;
}

/** An app a person has, or was invited to */
export interface PersonApp {
  source_id: number;
  state: 'connected' | 'invited';
}

/** Open registration with e-mail: the account follows once the link in the mail is used */
export interface RegistrationPending {
  email: string;
}

export type InvitationKind = 'signup' | 'password_reset' | 'verify_email' | 'registration';

export interface InvitationInfo {
  kind: InvitationKind;
  username: string | null;
  /** verify_email, registration: the address being confirmed */
  email: string | null;
  expires_at: string;
  /** The names of the apps that come with it */
  apps: string[];
}

export type SecurityDetails = Record<string, string | number | boolean | string[] | null>;

export interface SecurityEvent {
  id: number;
  created_at: string;
  event: string;
  actor_user_id: number | null;
  actor_username: string | null;
  target_user_id: number | null;
  target_username: string | null;
  /** Only for failed attempts and blocks, shortened: IPv4 /24, IPv6 /48 */
  ip_prefix: string | null;
  details: SecurityDetails;
}

export interface SecurityEventPage {
  events: SecurityEvent[];
  next_before_id: number | null;
  /** SECURITY_LOG_DAYS: how long entries are kept */
  retention_days: number;
}

/** An entry about the own account; an instance admin who acted stays unnamed */
export interface OwnSecurityEvent {
  id: number;
  created_at: string;
  event: string;
  actor: 'self' | 'admin' | null;
  ip_prefix: string | null;
  details: SecurityDetails;
}

export interface OwnSecurityEventPage {
  events: OwnSecurityEvent[];
  next_before_id: number | null;
}

// --- The apps of the overview --------------------------------------------------------------------

/** `calendar` is no app but a calendar read from an address (ICS): it has no page to open */
export type AppKind = 'pomale' | 'kochma' | 'machma' | 'fahrma' | 'rennma' | 'leistma' | 'teilma' | 'calendar';
/** Who enters the key: each person, or an admin once for the household; null = no data yet */
export type KeyHolder = 'person' | 'household' | null;

/** An app as admins manage it (/admin/apps) */
export interface AdminApp {
  id: number;
  kind: AppKind;
  name: string;
  /** Empty for a calendar */
  public_url: string;
  internal_url: string | null;
  group_id: number | null;
  enabled: boolean;
  /** The app logs in through the same provider: people linked to it open it with ?via=provider */
  pass_login: boolean;
  position: number;
  key_holder: KeyHolder;
  /** The last characters of the household's key; of a calendar's address only the host */
  household_key_hint: string | null;
  person_keys: number;
}

/** Whether an app answers its health check, for the administration */
export interface AppState {
  id: number;
  reachable: boolean;
  version: string | null;
  /** The last four only for a calendar */
  reason: 'timeout' | 'unreachable' | 'invalid' | 'unauthorized' | 'moved' | 'no_address' | 'key_unreadable' | null;
  /** Marked as logging in through the same provider, but too old for it */
  warning: 'pass_login_too_old' | null;
  needs_version: string | null;
}

/** An app as a person sees it in the profile */
export interface AccountKey {
  source_id: number;
  kind: AppKind;
  name: string;
  public_url: string;
  /** Where a link opens the app for this person: public_url, or with ?via=provider */
  open_url: string;
  key_holder: KeyHolder;
  has_key: boolean;
  hint: string | null;
  updated_at: string | null;
  /** Whether this app can be connected with one confirmation there */
  connectable: boolean;
  /** The key came from connecting, not from a hand */
  connected: boolean;
  /** Connected before this version learned to do more: connecting again allows it */
  outdated: boolean;
  /** Who invited this person to the app: connecting makes an account there */
  invited_by: string | null;
  /** The key may also let new people into the app (admins only) */
  may_invite: boolean;
  /** The household or group chosen in the app, and the account there */
  group_name: string | null;
  account_name: string | null;
}

/** What became of the key in the app after disconnecting here */
export interface KeyRemoved {
  in_app: 'withdrawn' | 'kept' | 'unreachable';
}

// --- Today --------------------------------------------------------------------------------------

export type TodayStatus = 'ok' | 'unconfigured' | 'error';
export type TodayReason =
  | 'no_data'
  | 'no_key'
  | 'no_household_key'
  | 'no_group'
  | 'timeout'
  | 'unauthorized'
  | 'unreachable'
  | 'invalid'
  | 'key_unreadable'
  | 'moved'
  | 'too_old';

/**
 * `path` on an entry: its own page in the app, to put on the app's address (lib/openApp). null: the
 * entry has no page of its own, or the app is too old to name it; the row then is no link.
 */
export interface HabitItem {
  /** null: pomale did not name it, so it is only shown */
  id: number | null;
  name: string;
  /** pomale's own words, only while it is open: "3 of 8 glasses" */
  progress: string | null;
  /** A weekly goal that is still open: how often this week, of how often */
  week?: { done: number; total: number } | null;
  done: boolean;
  /** Only for a habit with an amount: how much, of how much, of what */
  value: number | null;
  target: number | null;
  unit: string | null;
  /** The target is a limit ("at most 2"): done means kept so far, and it is never open */
  at_most: boolean;
  /** The seven days up to today, the oldest first: how much was done, 0 to 1; null: not due. Empty: not known */
  days: (number | null)[];
}

export interface HabitsToday {
  /** pomale's own today, the day a tick counts for */
  date: string;
  due: number;
  done: number;
  /** Everything due today, the done ones too (as far as pomale names them) */
  items: HabitItem[];
  /** What is to stay below an amount today */
  limits: HabitItem[];
  open: HabitItem[];
  open_count: number;
  /** One sentence from pomale, in the account's language */
  message: string;
  /** The seven days up to today, the oldest first, for the small chart; empty with a pomale before 1.3.0 */
  last_days: { date: string; due: number; done: number }[];
}

export type Daytime = 'morning' | 'midday' | 'evening';
export type Meal = { slot: string | null; title: string | null; kind: string; done: boolean; path: string | null; daytime: Daytime | null };
export interface Chore {
  title: string;
  list: string;
  overdue_days: number;
  turn_name: string | null;
  path: string | null;
  /** null: a machma that does not name its tasks */
  id: number | null;
  /** The date a tick is for */
  due_on: string | null;
  /** Whether it is this person's; null: machma did not say, or was asked with the household's key */
  mine: boolean | null;
  /** Ticked off here just now; the next answer leaves it out */
  done?: boolean;
}

export interface ShoppingItem {
  /** null: kochma did not name the line, so it is only shown */
  id: number | null;
  text: string;
  /** Ticked off on this page; kochma leaves such lines out the next time */
  checked?: boolean;
}

export interface KitchenToday {
  /** `daytime`: where in the day the meal belongs; null: kochma does not say (a snack, or a version before 1.4.0) */
  meals: Meal[];
  shopping: ShoppingItem[];
  shopping_count: number;
  /** The shopping list */
  shopping_path: string | null;
  expiring: { name: string; best_before: string; leftovers: boolean }[];
  expiring_count: number;
}

export interface ChoresToday {
  /** Due today or overdue, the oldest first (at most 8) */
  due: Chore[];
  due_count: number;
  overdue_count: number;
  /** Ticked off today */
  done: number;
  /** Monday to Sunday: ticked off, of that and what is still due; null with a machma before rc.8 */
  week: { done: number; total: number } | null;
  /** Whom a tick can count for; null: a machma that cannot be ticked off from here (before rc.10) */
  people: { id: number; name: string }[] | null;
}

/** What an app says about tomorrow, from the evening on */
export interface TomorrowOfSource {
  meals: Meal[] | null;
  /** What falls due tomorrow */
  chores: Chore[] | null;
  chores_count: number;
}

export interface CarToday {
  /** From today to the end of tomorrow; times on the group's clock, without a zone */
  reservations: { car: string; starts_at: string; ends_at: string; name: string; mine: boolean; path: string | null }[];
  reservations_count: number;
  open_trips: { car: string; date: string; start_km: number; name: string; mine: boolean; path: string | null }[];
  /** Only the person's own: above 0 they get money back, below 0 they pay; null = not known now */
  balance: { cents: number; currency: string } | null;
}

/** An event of a calendar. Days are both included; without times it lasts the whole day(s) */
export interface CalendarEvent {
  /** null: the calendar shares only that something is on */
  title: string | null;
  location: string | null;
  starts_on: string;
  ends_on: string;
  /** On the household's clock, without a zone */
  starts_at: string | null;
  ends_at: string | null;
}

export type Sport = 'swim' | 'bike' | 'run' | 'strength' | 'other';

/** A training: planned, or done */
export interface Session {
  sport: Sport;
  /** Only a planned one has a kind, and only one rennma knows how to name */
  kind: 'easy' | 'long' | 'threshold' | 'intervals' | 'strength' | 'race' | null;
  minutes: number;
  meters: number | null;
  done: boolean;
  path: string | null;
}

/** rennma's balance of the day in short: what it suggests, never why */
export interface TrainingBalance {
  /** The person has not said yet how they feel; until then nothing is suggested */
  asks_feeling: boolean;
  /** Only without a plan: how intense the day may be */
  advice: { level: 'rest' | 'easy' | 'steady' | 'hard'; sport: Sport | null; minutes_from: number | null; minutes_to: number | null } | null;
  /** Only with a plan, for today's session; null: as planned */
  session: 'easier' | 'rest' | null;
  /** done: null = nobody can say yet */
  challenge: { text: string; done: boolean | null } | null;
}

export interface TrainingToday {
  /** What is still planned for today, then what was done */
  sessions: Session[];
  /** This week; planned: null without a plan */
  minutes_done: number;
  minutes_planned: number | null;
  /** The four weeks up to today, the oldest first */
  last_days: { date: string; minutes: number }[];
  goal: { name: string; days_left: number } | null;
  readiness: 'good' | 'easy' | 'rest' | null;
  /** null: a rennma that has no balance yet */
  balance: TrainingBalance | null;
}

/** What can still be spent until payday, or until the end of the month without one */
export interface MoneyFree {
  /** Below zero: so much is missing */
  cents: number;
  per_day_cents: number;
  /** Payday, or the first day of the next month */
  until: string;
  until_payday: boolean;
  /** The last day leistma knows the bookings of; what came after it is an estimate */
  known_on: string;
}

export interface DueItem {
  name: string;
  day: string;
  /** What goes off the account, above zero */
  cents: number;
  path: string | null;
}

/** An amount that is open between people, above zero; `to_me`: the person gets it back, otherwise they owe it. */
export interface OpenAmount {
  cents: number;
  currency: string;
  to_me: boolean;
}

export interface SharedToday {
  /** Over all groups, euros first and the larger way first; empty when all is settled */
  open: OpenAmount[];
}

export interface MoneyToday {
  /** null: no balance to go by yet */
  free: MoneyFree | null;
  /** From today until then, the next one first */
  due: DueItem[];
}

export interface CalendarToday {
  /** Today and tomorrow, in order */
  events: CalendarEvent[];
  events_count: number;
}

export interface TodaySource {
  id: number;
  kind: AppKind;
  name: string;
  public_url: string;
  /** Where the card opens the app for this person: public_url, or with ?via=provider. Empty for a calendar */
  open_url: string;
  key_holder: KeyHolder;
  /** What connecting allowed; null: no key, or one that was entered by hand */
  scopes: string[] | null;
  status: TodayStatus;
  reason: TodayReason | null;
  habits: HabitsToday | null;
  kitchen: KitchenToday | null;
  chores: ChoresToday | null;
  car: CarToday | null;
  training: TrainingToday | null;
  money: MoneyToday | null;
  shared: SharedToday | null;
  calendar: CalendarToday | null;
  tomorrow: TomorrowOfSource | null;
}

export interface Today {
  date: string;
  /** From the evening on: the day after, which the page then shows as well */
  tomorrow: string | null;
  sources: TodaySource[];
}

export interface DayTask {
  /** The day it was ticked off, or stands on: an overdue one on today */
  day: string;
  title: string;
  /** null for what is ticked off */
  list: string | null;
  done: boolean;
  overdue_days: number;
  /** Whose turn it is, or who did it */
  name: string | null;
  /** One more date of a task that repeats */
  expected: boolean;
  path: string | null;
}

/** What one app or calendar says about several days; which lists it fills depends on its kind. */
export interface DaysSource {
  id: number;
  kind: AppKind;
  name: string;
  open_url: string;
  key_holder: KeyHolder;
  status: 'ok' | 'unconfigured' | 'error';
  reason: TodayReason | null;
  /** With `too_old`: the first version of the app that answers for several days */
  needs_version: string | null;
  meals: (Meal & { day: string })[];
  tasks: DayTask[];
  reservations: CarToday['reservations'];
  /** null: not a car */
  trips: number | null;
  sessions: (Session & { day: string })[];
  events: CalendarEvent[];
  /** Only for up to two weeks */
  habits: HabitsToday['last_days'];
}

export interface Days {
  /** Today on the household's clock */
  date: string;
  start: string;
  end: string;
  sources: DaysSource[];
}

/** One workout of the person, a star of the galaxy */
export interface Workout {
  id: number;
  date: string;
  sport: Sport;
  minutes: number;
  km: number | null;
  /** From easy (0) to very hard (4); null without a heart rate */
  intensity: number | null;
  load: number | null;
}

export interface WorkoutsSource {
  id: number;
  name: string;
  open_url: string;
  key_holder: KeyHolder;
  status: TodayStatus;
  reason: TodayReason | null;
  needs_version: string | null;
  /** The page of one workout in its app, with {id} for its number */
  path: string;
  /** Oldest first */
  workouts: Workout[];
}

export interface Workouts {
  /** Null: no app of the household knows workouts */
  source: WorkoutsSource | null;
}
