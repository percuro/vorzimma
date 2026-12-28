import { useI18n } from './context';

/**
 * The words of the areas and of what the "+" opens. A file of its own, loaded with those pages: the
 * language files are part of the app's start, and these would make up a third of it.
 */
const de = {
  title: 'Bereiche',
  food: 'Essen',
  car: 'Auto',
  money: 'Geld',
  training: 'Training',
  apps: 'Die Apps',
};

const en: typeof de = {
  title: 'Areas',
  food: 'Food',
  car: 'Car',
  money: 'Money',
  training: 'Training',
  apps: 'The apps',
};

export type AreaMessages = typeof de;
export const areaWords = { de, en };

export const useAreaT = (): AreaMessages => areaWords[useI18n().lang];
