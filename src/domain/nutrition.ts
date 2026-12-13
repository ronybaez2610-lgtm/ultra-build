import type { MealLabel } from './schedule';

export const NUTRIENT_KEYS = ['protein_g', 'kcal', 'carbs_g', 'fat_g', 'fiber_g'] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
/** null o ausente = desconocido */
export type Nutrients = Partial<Record<NutrientKey, number | null>>;

export interface FoodUnit {
  key: string;
  label: string;
  g: number;
}

export interface FoodLike {
  basis: '100g' | 'portion';
  portion_g?: number | null;
  portion_label?: string | null;
  nutrients: Nutrients;
  units?: FoodUnit[];
}

export interface MealItem {
  id: string;
  food_ref?: string | null;
  name: string;
  qty: number;
  /** 'g', 'portion' o la clave de una unidad del alimento */
  unit: string;
  unit_label?: string;
  grams: number | null;
  nutrients: Nutrients;
  /** Texto libre cuando no hay alimento elegido */
  text?: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Nutrientes de una cantidad de alimento. Lo que no se sabe queda en null. */
export function itemNutrients(food: FoodLike, qty: number, unit: string): { grams: number | null; nutrients: Nutrients } {
  let grams: number | null = null;
  let factor: number | null = null; // multiplicador sobre los valores guardados del alimento

  if (unit === 'g') {
    grams = qty;
  } else if (unit === 'portion') {
    if (food.basis === 'portion') {
      factor = qty;
      grams = food.portion_g ? qty * food.portion_g : null;
    } else if (food.portion_g) {
      grams = qty * food.portion_g;
    }
  } else {
    const u = food.units?.find((x) => x.key === unit);
    if (u) grams = qty * u.g;
  }

  if (factor == null && grams != null) {
    if (food.basis === '100g') factor = grams / 100;
    else if (food.portion_g) factor = grams / food.portion_g;
  }

  const nutrients: Nutrients = {};
  for (const k of NUTRIENT_KEYS) {
    const v = food.nutrients[k];
    nutrients[k] = factor != null && typeof v === 'number' ? round1(v * factor) : null;
  }
  return { grams: grams != null ? round1(grams) : null, nutrients };
}

export interface Totals {
  totals: Record<NutrientKey, number>;
  partial: Record<NutrientKey, boolean>;
}

export function sumNutrients(items: { nutrients: Nutrients }[]): Totals {
  const totals = {} as Record<NutrientKey, number>;
  const partial = {} as Record<NutrientKey, boolean>;
  for (const k of NUTRIENT_KEYS) {
    totals[k] = 0;
    partial[k] = false;
  }
  for (const it of items) {
    for (const k of NUTRIENT_KEYS) {
      const v = it.nutrients?.[k];
      if (typeof v === 'number') totals[k] = round1(totals[k] + v);
      else partial[k] = true;
    }
  }
  return { totals, partial };
}

/** 1,6 g por kilo, redondeado a 5 g: 71 kg → 115 g. */
export function proteinGoal(weightKg: number, gPerKg = 1.6): number {
  return Math.round((weightKg * gPerKg) / 5) * 5;
}

/** Porción de una receta por peso final: 300 g de una olla de 1.200 g = 0,25 de cada nutriente. */
export function recipePortion(total: Nutrients, totalGrams: number, portionGrams: number): Nutrients {
  const f = totalGrams > 0 ? portionGrams / totalGrams : 0;
  const out: Nutrients = {};
  for (const k of NUTRIENT_KEYS) {
    const v = total[k];
    out[k] = typeof v === 'number' ? round1(v * f) : null;
  }
  return out;
}

const MEAL_WEIGHT: Record<MealLabel, number> = { desayuno: 1, almuerzo: 1, merienda: 0.6, cena: 1, colacion: 0.6 };

/** Reparte la proteína que falta entre las comidas que quedan (merienda pesa menos). */
export function remainingProtein(goal: number, eaten: number, remainingMeals: MealLabel[]) {
  const remaining = Math.max(0, Math.round(goal - eaten));
  const weights = remainingMeals.map((m) => MEAL_WEIGHT[m]);
  const sum = weights.reduce((a, b) => a + b, 0);
  const split = remainingMeals.map((label, i) => ({
    label,
    grams: sum > 0 ? Math.round((remaining * weights[i]) / sum) : 0,
  }));
  return { remaining, split };
}
