/**
 * Pesos que realmente se pueden armar con la barra (página 14).
 * Todo en gramos enteros. Solo montajes simétricos: de cada disco se usa,
 * por lado, como máximo la mitad entera de los que hay.
 */
export interface PlateStock {
  mass_g: number;
  qty: number;
}

export interface Loadout {
  total_g: number;
  /** Discos de un lado, del más pesado al más liviano */
  perSide: number[];
}

export function barLoadouts(barG: number, plates: PlateStock[], collarsG = 0): Loadout[] {
  const types = plates
    .filter((p) => p.mass_g > 0 && p.qty >= 2)
    .map((p) => ({ mass: p.mass_g, pairs: Math.floor(p.qty / 2) }))
    .sort((a, b) => b.mass - a.mass);

  // suma por lado → combinación con menos discos
  let reach = new Map<number, number[]>([[0, []]]);
  for (const t of types) {
    const next = new Map(reach);
    for (const [sum, combo] of reach) {
      for (let c = 1; c <= t.pairs; c++) {
        const s = sum + c * t.mass;
        const candidate = [...combo, ...Array<number>(c).fill(t.mass)];
        const prev = next.get(s);
        if (!prev || candidate.length < prev.length) next.set(s, candidate);
      }
    }
    reach = next;
  }

  return [...reach.entries()]
    .map(([side, combo]) => ({ total_g: barG + collarsG + 2 * side, perSide: [...combo].sort((a, b) => b - a) }))
    .sort((a, b) => a.total_g - b.total_g);
}

/** Carga válida más próxima por debajo (o igual) del objetivo. */
export function nearestBelow(loads: Loadout[], target_g: number): Loadout | null {
  let best: Loadout | null = null;
  for (const l of loads) if (l.total_g <= target_g) best = l;
  return best;
}

/** Siguiente carga posible por encima de la actual. */
export function nextAbove(loads: Loadout[], current_g: number): Loadout | null {
  return loads.find((l) => l.total_g > current_g) ?? null;
}

/** 24000 → "24 kg"; 24500 → "24,5 kg" */
export function formatKg(g: number): string {
  const kg = g / 1000;
  return `${kg.toLocaleString('es-PY', { maximumFractionDigits: 2 })} kg`;
}
