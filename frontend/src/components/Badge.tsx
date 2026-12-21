import type { ReactNode } from 'react';
import type { Topic } from '../lib/topics';
import { BasketIcon, CalendarIcon, CarIcon, CheckCircleIcon, ChecklistIcon, PotIcon } from './Icons';

const SIGNS: Record<Topic, ReactNode> = {
  habits: <CheckCircleIcon />,
  chores: <ChecklistIcon />,
  food: <PotIcon />,
  shopping: <BasketIcon />,
  car: <CarIcon />,
  calendar: <CalendarIcon />,
};

/** What an entry is about: the one small spot of an app's colour on Today. The words always stand beside it. */
export const Badge = ({ topic }: { topic: Topic }) => <span className={`sign ${topic}`} aria-hidden="true">{SIGNS[topic]}</span>;
