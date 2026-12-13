import Dexie, { type Table } from 'dexie';
import type { Settings } from '../domain/defaults';
import type { MealItem, Nutrients } from '../domain/nutrition';
import type { MealLabel, TrainingOverride } from '../domain/schedule';

export interface BaseRow {
  id: string;
  owner_id: string;
  created_at?: string;
  updated_at?: string;
  revision?: number;
  deleted_at?: string | null;
  /** 1 = hay un cambio local que todavía no llegó al servidor */
  _dirty?: number;
  /** contador local de versiones, para no pisar un cambio hecho mientras se sincronizaba */
  _lv?: number;
}

export interface ProfileRow extends BaseRow {
  nickname: string | null;
  tz: string;
  city: string | null;
  settings: Partial<Settings>;
  onboarded_at: string | null;
}

export interface DayGoals {
  waterMl?: number | null;
  proteinG?: number | null;
  sleepMin?: number | null;
}

export interface DayOverrides {
  training?: TrainingOverride | null;
}

export interface DayRow extends BaseRow {
  local_date: string;
  tz: string;
  woke_at: string | null;
  got_up_at: string | null;
  night_awake_min: number | null;
  energy: number | null;
  discomfort: string | null;
  goals: DayGoals;
  overrides: DayOverrides;
  note: string | null;
}

export interface SleepRow extends BaseRow {
  local_date: string;
  kind: 'main' | 'nap';
  start_at: string;
  end_at: string;
  source: string;
  external_id: string | null;
}

export interface BlockRow extends BaseRow {
  title: string;
  kind: 'class' | 'futsal' | 'work' | 'study' | 'other';
  weekdays: number[];
  on_date: string | null;
  start_min: number;
  end_min: number;
  margin_before_min: number;
  margin_after_min: number;
  skip_dates: string[];
  active: boolean;
}

export type DrinkKind = 'water' | 'terere' | 'other';

export interface DrinkRow extends BaseRow {
  local_date: string;
  occurred_at: string;
  tz: string;
  kind: DrinkKind;
  volume_ml: number;
  container: string | null;
  note: string | null;
}

export interface FoodRow extends BaseRow {
  name: string;
  brand: string | null;
  basis: '100g' | 'portion';
  portion_label: string | null;
  portion_g: number | null;
  nutrients: Nutrients;
  source: string;
  favorite: boolean;
  version: number;
}

export interface MealRow extends BaseRow {
  local_date: string;
  occurred_at: string;
  tz: string;
  label: MealLabel;
  items: MealItem[];
  note: string | null;
}

export type EquipmentType = 'bar' | 'plate' | 'collar' | 'dumbbell' | 'backpack' | 'pullup_bar' | 'band' | 'other';

export interface EquipmentRow extends BaseRow {
  type: EquipmentType;
  label: string | null;
  mass_g: number | null;
  quantity: number;
  meta: { fixed?: boolean | null; note?: string };
  valid_from: string | null;
}

export interface MeasurementRow extends BaseRow {
  kind: 'weight' | 'height' | 'waist' | 'arm';
  value: number;
  unit: 'kg' | 'cm';
  measured_at: string;
  local_date: string;
  side: 'left' | 'right' | null;
  note: string | null;
}

export const SYNC_TABLES = [
  'profiles',
  'calendar_blocks',
  'equipment_items',
  'foods',
  'days',
  'sleep_segments',
  'drinks',
  'meals',
  'measurements',
] as const;
export type TableName = (typeof SYNC_TABLES)[number];

export interface OutboxEntry {
  seq?: number;
  table: TableName;
  row_id: string;
  queued_at: string;
  attempts: number;
  /** El servidor rechazó el cambio: requiere revisión */
  failed?: number;
  error?: string | null;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

export class UltraDB extends Dexie {
  profiles!: Table<ProfileRow, string>;
  days!: Table<DayRow, string>;
  sleep_segments!: Table<SleepRow, string>;
  calendar_blocks!: Table<BlockRow, string>;
  drinks!: Table<DrinkRow, string>;
  foods!: Table<FoodRow, string>;
  meals!: Table<MealRow, string>;
  equipment_items!: Table<EquipmentRow, string>;
  measurements!: Table<MeasurementRow, string>;
  outbox!: Table<OutboxEntry, number>;
  meta!: Table<MetaRow, string>;

  constructor(name = 'ultra-build') {
    super(name);
    this.version(1).stores({
      profiles: 'id',
      days: 'id, local_date',
      sleep_segments: 'id, local_date',
      calendar_blocks: 'id',
      drinks: 'id, local_date',
      foods: 'id, name',
      meals: 'id, local_date, label',
      equipment_items: 'id, type',
      measurements: 'id, kind, local_date',
      outbox: '++seq, &[table+row_id]',
      meta: 'key',
    });
  }
}

export const db = new UltraDB();

export async function getMeta<T>(key: string, d: UltraDB = db): Promise<T | undefined> {
  return (await d.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown, d: UltraDB = db): Promise<void> {
  await d.meta.put({ key, value });
}

export const live = <T extends { deleted_at?: string | null }>(rows: T[]) => rows.filter((r) => !r.deleted_at);
