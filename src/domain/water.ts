export interface DrinkLike {
  volume_ml: number;
  kind: 'water' | 'terere' | 'other';
  deleted_at?: string | null;
}

export function waterTotals(drinks: DrinkLike[]) {
  let water = 0;
  let terere = 0;
  let other = 0;
  for (const d of drinks) {
    if (d.deleted_at) continue;
    if (d.kind === 'water') water += d.volume_ml;
    else if (d.kind === 'terere') terere += d.volume_ml;
    else other += d.volume_ml;
  }
  return { total: water + terere + other, water, terere, other };
}

export function percent(value: number, goal: number | null | undefined): number | null {
  if (!goal || goal <= 0) return null;
  return Math.round((100 * value) / goal);
}
