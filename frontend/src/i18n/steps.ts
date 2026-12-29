import { useI18n } from './context';

/** "kochma, machma und teilma" */
const inWords = (names: string[], lang: string) => new Intl.ListFormat(lang).format(names);

/** One invitation for the overview and its apps: choosing them, and connecting them in one go. */
const de = {
  // --- The new person, and whoever connects several apps
  title: 'Erste Schritte',
  invited: (name: string) => `${name} hat dich auch zu diesen Apps eingeladen. Du bestätigst jede einmal, dann steht hier alles beisammen.`,
  intro: 'Verbinde deine Apps: Du bestätigst jede einmal, dann steht hier alles beisammen.',
  connectAll: (n: number, name: string) => (n === 1 ? `${name} verbinden` : `${n} Apps verbinden`),
  later: 'Später',
  all: 'Alles ist verbunden. Auf „Heute“ steht ab jetzt, was ansteht.',
  nothing: 'Hier ist nichts zu verbinden.',
  toToday: 'Zu „Heute“',
  goingOn: (app: string, place: number, of: number) => `Weiter mit ${app} (${place} von ${of}) …`,
  signupIntro: (apps: string[]) => `Du wurdest eingeladen. Lege deinen Zugang an, danach geht es weiter mit ${inWords(apps, 'de')}.`,
  offered: (name: string, app: string) => `${name} hat dich zu ${app} eingeladen. Einen Zugang legst du dort in einem Schritt an.`,
  ownAccess: 'Ich habe dort schon einen Zugang',

  // --- The administration
  apps: 'Was soll die Person bekommen?',
  into: (group: string) => `kommt in „${group}“`,
  allowText: 'Sollen Apps mitkommen? Erlaube jeder einmal, dass du von hier aus einlädst.',
  allow: (n: number, name: string) => (n === 1 ? `${name} erlauben` : `${n} Apps erlauben`),
  allowMore: (n: number, name: string) => (n === 1 ? `Auch ${name} erlauben` : `${n} weitere Apps erlauben`),
  more: 'Mehr',
  app: 'Apps',
  noneYet: 'Noch keine',
  offerTitle: (name: string) => `Welche Apps bekommt ${name}?`,
  offerText: 'Die Person sieht die Einladung in ihrem Profil und bestätigt jede App selbst.',
  isConnected: 'ist verbunden',
};

const en: StepsMessages = {
  title: 'First steps',
  invited: (name: string) => `${name} has invited you to these apps as well. You confirm each once, then everything is here in one place.`,
  intro: 'Connect your apps: you confirm each once, then everything is here in one place.',
  connectAll: (n: number, name: string) => (n === 1 ? `Connect ${name}` : `Connect ${n} apps`),
  later: 'Later',
  all: 'Everything is connected. From now on “Today” shows what is on.',
  nothing: 'There is nothing to connect here.',
  toToday: 'To “Today”',
  goingOn: (app: string, place: number, of: number) => `On to ${app} (${place} of ${of}) …`,
  signupIntro: (apps: string[]) => `You were invited. Create your account, then it goes on with ${inWords(apps, 'en')}.`,
  offered: (name: string, app: string) => `${name} has invited you to ${app}. You create an account there in one step.`,
  ownAccess: 'I already have an account there',

  apps: 'What should the person get?',
  into: (group: string) => `joins “${group}”`,
  allowText: 'Should apps come along? Allow each one once that you invite people from here.',
  allow: (n: number, name: string) => (n === 1 ? `Allow ${name}` : `Allow ${n} apps`),
  allowMore: (n: number, name: string) => (n === 1 ? `Allow ${name} as well` : `Allow ${n} more apps`),
  more: 'More',
  app: 'Apps',
  noneYet: 'None yet',
  offerTitle: (name: string) => `Which apps does ${name} get?`,
  offerText: 'The person sees the invitation in their profile and confirms each app themselves.',
  isConnected: 'is connected',
};

export type StepsMessages = typeof de;
export const stepsWords = { de, en };

export const useStepsT = (): StepsMessages => stepsWords[useI18n().lang];
