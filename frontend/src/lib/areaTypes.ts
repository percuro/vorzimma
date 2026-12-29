/** The areas: what an app says beyond today, and what can be written there (backend: schemas/areas.py). */

// --- Food (kochma) ------------------------------------------------------------------------------

export interface PlanEntry {
  id: number;
  day: string;
  /** null: planned for the day, without a meal */
  slot_id: number | null;
  kind: 'recipe' | 'leftovers' | 'note' | 'product';
  title: string | null;
  recipe: { id: number } | null;
  servings: number | null;
  done: boolean;
  version: number;
  /** The recipe's page in kochma */
  path: string | null;
}

export interface KitchenWeek {
  /** Monday */
  start: string;
  today: string;
  slots: { id: number; name: string }[];
  entries: PlanEntry[];
}

export interface Recipe {
  id: number;
  title: string;
  servings: number;
  last_cooked_on: string | null;
}

export interface ShoppingLine {
  id: number;
  product: { name: string; singular: string | null; plural: string | null };
  /** A whole number or a fraction: "200", "3/2" */
  amount: string | null;
  unit: { name: string; plural: string | null } | null;
  note: string | null;
  checked: boolean;
  version: number;
}

// --- Car (fahrma) -------------------------------------------------------------------------------

export interface DriveCar {
  id: number;
  name: string;
  /** The odometer after the last trip */
  last_km: number;
  open_trip: { id: number; date: string; start_km: number; name: string; mine: boolean } | null;
}

export interface Reservation {
  id: number;
  car_id: number;
  user_id: number;
  /** On the group's clock, without a zone */
  starts_at: string;
  ends_at: string;
  note: string | null;
  created_by: number;
}

export interface CarArea {
  today: string;
  cars: DriveCar[];
  people: { id: number; name: string; me: boolean }[];
  /** From today on, the soonest first */
  reservations: Reservation[];
}

// --- Tasks (machma) -----------------------------------------------------------------------------

export type Freq = 'once' | 'day' | 'week' | 'month' | 'year';

export interface Task {
  id: number;
  list_id: number;
  title: string;
  note: string | null;
  rule: { freq: Freq; interval: number };
  /** As shown, moved past the days the task rests on; null: some day */
  due_on: string | null;
  /** The date that is ticked off or skipped */
  stored_due_on: string | null;
  assign_mode: 'person' | 'rotation' | 'open';
  /** Whom it is for now; null: anyone */
  assignee_id: number | null;
  rotation: number[];
  status: 'overdue' | 'today' | 'soon' | 'later' | 'paused' | 'someday' | 'closed';
  overdue_days: number;
  version: number;
  /** The task's page in machma */
  path: string | null;
}

export interface TaskBoard {
  today: string;
  lists: { id: number; name: string; archived: boolean }[];
  tasks: Task[];
  people: { id: number; name: string }[];
}

// --- Habits (pomale) ----------------------------------------------------------------------------

export interface HabitDay {
  date: string;
  state: 'not_planned' | 'open' | 'done' | 'extra_done' | 'future' | 'paused' | 'partial';
  value: number | null;
  target: number | null;
  /** The target is a limit: done is kept, open is passed */
  at_most: boolean;
}

export interface HabitDays {
  id: number;
  name: string;
  goal_type: 'days' | 'weekly_count' | 'quantity';
  unit: string | null;
  archived: boolean;
  days: HabitDay[];
}

export interface HabitsArea {
  today: string;
  habits: HabitDays[];
}

// --- Money (teilma) -----------------------------------------------------------------------------

export interface SharedGroup {
  id: number;
  name: string;
  currency: string;
  today: string;
  /** `balance_cents`: above 0 the person gets money, below 0 they owe */
  people: { user_id: number; display_name: string; me: boolean; balance_cents: number }[];
  /** The group shares in fixed parts: an expense that names nobody follows them */
  usual_split: boolean;
}

export interface SharedArea {
  groups: SharedGroup[];
  /** Between the person and each other one, over all groups: above 0 the person gets it */
  people: { user_id: number; display_name: string; currency: string; cents: number }[];
}
