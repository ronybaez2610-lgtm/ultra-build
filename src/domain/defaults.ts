import type { ScheduleSettings, TrainingPlan } from './schedule';

export interface WaterSettings {
  mode: 'track' | 'goal';
  goalMl: number;
  glasses: number[];
  lastOtherMl: number | null;
  /** false = la meta cuenta solo agua sola (como en el documento) */
  countAll: boolean;
}

export interface SleepSettings {
  goalMin: number;
  prepMin: number;
  wakeTargetMin: number | null;
}

export type ScheduleCore = Omit<ScheduleSettings, 'wakeTargetMin' | 'sleepGoalMin' | 'bedPrepMin'>;

export interface Settings {
  objectives: string[];
  heightCm: number | null;
  proteinGoalG: number | null;
  water: WaterSettings;
  sleep: SleepSettings;
  schedule: ScheduleCore;
  weeklyPlan: Record<string, TrainingPlan>;
  showMacros: boolean;
  privateMode: boolean;
  /** Fecha de inicio del plan de 24 semanas */
  planStart: string | null;
}

export const DEFAULT_WEEKLY_PLAN: Record<string, TrainingPlan> = {
  '1': { name: 'Piernas A', minutes: 32, kind: 'strength' },
  '2': { name: 'Torso A', minutes: 32, kind: 'strength' },
  '3': { name: 'Piernas B', minutes: 32, kind: 'strength' },
  '4': { name: 'Cardio', minutes: 30, kind: 'cardio' },
  '5': { name: 'Torso B', minutes: 32, kind: 'strength' },
  '6': { name: 'Futsal', minutes: 60, kind: 'sport' },
  '7': { name: 'Descanso', minutes: 0, kind: 'rest' },
};

export const DEFAULT_SCHEDULE: ScheduleCore = {
  breakfastOffsetMin: 30,
  lunchOffsetMin: 240,
  snackEnabled: true,
  snackAfterLunchMin: 210,
  snackMinGapMin: 120,
  dinnerMin: 20 * 60 + 30,
  mealDuration: { desayuno: 20, almuerzo: 30, merienda: 15, cena: 30 },
  digestMin: 30,
  trainingPreferredMin: 16 * 60 + 35,
  trainingLatestEndMin: 22 * 60 + 30,
  shortSessionMin: 20,
};

export const DEFAULT_SETTINGS: Settings = {
  objectives: ['fuerza', 'musculo', 'cardio', 'futsal'],
  heightCm: null,
  proteinGoalG: null,
  water: { mode: 'goal', goalMl: 1800, glasses: [150, 250, 500], lastOtherMl: null, countAll: false },
  sleep: { goalMin: 8 * 60, prepMin: 25, wakeTargetMin: null },
  schedule: DEFAULT_SCHEDULE,
  weeklyPlan: DEFAULT_WEEKLY_PLAN,
  showMacros: false,
  privateMode: false,
  planStart: null,
};

/** Completa ajustes guardados con los valores por defecto (sirve cuando se agregan campos nuevos). */
export function withDefaults(s: Partial<Settings> | null | undefined): Settings {
  const v = s ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...v,
    water: { ...DEFAULT_SETTINGS.water, ...(v.water ?? {}) },
    sleep: { ...DEFAULT_SETTINGS.sleep, ...(v.sleep ?? {}) },
    schedule: {
      ...DEFAULT_SCHEDULE,
      ...(v.schedule ?? {}),
      mealDuration: { ...DEFAULT_SCHEDULE.mealDuration, ...(v.schedule?.mealDuration ?? {}) },
    },
    weeklyPlan: { ...DEFAULT_WEEKLY_PLAN, ...(v.weeklyPlan ?? {}) },
  };
}

export function scheduleSettings(s: Settings): ScheduleSettings {
  return {
    ...s.schedule,
    wakeTargetMin: s.sleep.wakeTargetMin,
    sleepGoalMin: s.sleep.goalMin,
    bedPrepMin: s.sleep.prepMin,
  };
}

export const OBJECTIVES = [
  { key: 'fuerza', label: 'Fuerza' },
  { key: 'musculo', label: 'Músculo' },
  { key: 'cardio', label: 'Cardio' },
  { key: 'futsal', label: 'Futsal' },
  { key: 'estudio', label: 'Estudio' },
  { key: 'habitos', label: 'Hábitos' },
];

export const WEEKDAYS = [
  { n: 1, short: 'L', name: 'Lunes' },
  { n: 2, short: 'M', name: 'Martes' },
  { n: 3, short: 'X', name: 'Miércoles' },
  { n: 4, short: 'J', name: 'Jueves' },
  { n: 5, short: 'V', name: 'Viernes' },
  { n: 6, short: 'S', name: 'Sábado' },
  { n: 7, short: 'D', name: 'Domingo' },
];

export const BLOCK_KINDS = [
  { key: 'class', label: 'Clases' },
  { key: 'work', label: 'Trabajo' },
  { key: 'futsal', label: 'Futsal' },
  { key: 'study', label: 'Estudio' },
  { key: 'other', label: 'Otro' },
];
