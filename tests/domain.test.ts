import { describe, expect, it } from 'vitest';
import { bedtimePlan, sleepSummary, formatDuration } from '../src/domain/sleep';
import { buildSchedule, bestSlot, type ScheduleInput, type FixedBlock } from '../src/domain/schedule';
import { DEFAULT_SETTINGS, scheduleSettings } from '../src/domain/defaults';
import { waterTotals, percent } from '../src/domain/water';
import { itemNutrients, proteinGoal, recipePortion, remainingProtein, sumNutrients } from '../src/domain/nutrition';
import { BUILTIN_BY_ID } from '../src/domain/foods';
import { barLoadouts, formatKg, nearestBelow, nextAbove } from '../src/domain/plates';
import { hhmm, instantAt, minutesInDay, personalDateOf } from '../src/lib/time';

const TZ = 'America/Asuncion';
const settings = scheduleSettings(DEFAULT_SETTINGS);
const clases: FixedBlock = { id: 'clases', title: 'Clases', kind: 'class', start: 18 * 60, end: 21 * 60, marginBefore: 20, marginAfter: 15 };
const torsoA = { name: 'Torso A', minutes: 32, kind: 'strength' as const };

function day(partial: Partial<ScheduleInput>): ScheduleInput {
  return { T: 515, wakeMin: 490, nowMin: null, blocks: [clases], training: torsoA, meals: [], settings, ...partial };
}
const at = (s: ReturnType<typeof buildSchedule>, key: string) => s.items.find((i) => i.key === key);

describe('Sueño (página 6)', () => {
  it('A01: dormido 23:55 a 08:10 con 25 min despierto = 470 min', () => {
    const seg = { kind: 'main' as const, start_at: '2026-12-14T23:55:00-03:00', end_at: '2026-12-15T08:10:00-03:00' };
    const s = sleepSummary([seg], 25);
    expect(s.spanMin).toBe(495);
    expect(s.sleepMin).toBe(470);
    expect(formatDuration(s.sleepMin)).toBe('7 h 50 min');
  });

  it('A09: dos fuentes solapadas suman su unión (7 h 15 min)', () => {
    const s = sleepSummary([
      { kind: 'main', start_at: '2026-12-15T00:00:00-03:00', end_at: '2026-12-15T07:00:00-03:00' },
      { kind: 'main', start_at: '2026-12-15T00:15:00-03:00', end_at: '2026-12-15T07:15:00-03:00' },
    ]);
    expect(s.spanMin).toBe(435);
  });

  it('la siesta queda aparte', () => {
    const s = sleepSummary([
      { kind: 'main', start_at: '2026-12-15T00:00:00-03:00', end_at: '2026-12-15T07:00:00-03:00' },
      { kind: 'nap', start_at: '2026-12-15T14:00:00-03:00', end_at: '2026-12-15T14:30:00-03:00' },
    ]);
    expect(s.sleepMin).toBe(420);
    expect(s.napMin).toBe(30);
  });

  it('para despertar 08:10 con 8 h: dormido 00:10, preparación 23:45', () => {
    const b = bedtimePlan(490, 480, 25);
    expect(hhmm(b.asleepBy)).toBe('00:10');
    expect(hhmm(b.prepStart)).toBe('23:45');
  });
});

describe('Motor de horarios (página 7)', () => {
  it('A02: sin «Ya me levanté» la agenda espera', () => {
    const s = buildSchedule(day({ T: null }));
    expect(s.started).toBe(false);
    expect(s.items.every((i) => i.kind === 'block')).toBe(true);
  });

  it('día habitual: levantarse 08:35', () => {
    const s = buildSchedule(day({}));
    expect(hhmm(at(s, 'desayuno')!.start)).toBe('09:05');
    expect(hhmm(at(s, 'almuerzo')!.start)).toBe('12:35');
    expect(hhmm(at(s, 'merienda')!.start)).toBe('16:05');
    expect(hhmm(s.training!.start)).toBe('16:35');
    expect(s.training!.end - s.training!.start).toBe(32);
    expect(hhmm(at(s, 'cena')!.start)).toBe('21:15');
    expect(at(s, 'block:clases')).toMatchObject({ start: 1080, end: 1260, status: 'fixed' });
  });

  it('A03: levantarse 11:35 → desayuno 12:05, almuerzo 15:35, clases intactas', () => {
    const s = buildSchedule(day({ T: 695 }));
    expect(hhmm(at(s, 'desayuno')!.start)).toBe('12:05');
    expect(hhmm(at(s, 'almuerzo')!.start)).toBe('15:35');
    expect(hhmm(s.training!.start)).toBe('16:35');
    expect(hhmm(at(s, 'cena')!.start)).toBe('21:15');
    expect(at(s, 'block:clases')).toMatchObject({ start: 1080, end: 1260 });
    expect(at(s, 'merienda')!.status).toBe('no_slot');
  });

  it('A04: corregir T conserva lo registrado y regenera lo demás', () => {
    const s = buildSchedule(day({ T: 695, meals: [{ label: 'desayuno', start: 545 }] }));
    expect(at(s, 'desayuno')).toMatchObject({ start: 545, status: 'done' });
    expect(hhmm(at(s, 'almuerzo')!.start)).toBe('15:35');
  });

  it('si no caben 32 min, ofrece 20 con los ejercicios principales', () => {
    const s = buildSchedule(day({ nowMin: 17 * 60 + 15 }));
    expect(s.training!.status).toBe('short');
    expect(hhmm(s.training!.start)).toBe('17:15');
    expect(s.training!.end - s.training!.start).toBe(20);
  });

  it('con menos de 20 min sugiere mover o saltar', () => {
    const s = buildSchedule(day({ nowMin: 17 * 60 + 25 }));
    expect(s.training!.status).toBe('no_slot');
  });

  it('una sesión confirmada no se mueve al recalcular', () => {
    const s = buildSchedule(day({ T: 695, trainingOverride: { status: 'moved', start: 600 } }));
    expect(s.training).toMatchObject({ start: 600, status: 'confirmed' });
  });

  it('en empate elige el horario más temprano', () => {
    const free = [
      { start: 0, end: 100 },
      { start: 200, end: 300 },
    ];
    expect(bestSlot(free, 50, 125)).toBe(50);
  });

  it('los días de descanso o partido no proponen pesas', () => {
    const s = buildSchedule(day({ training: { name: 'Descanso', minutes: 0, kind: 'rest' } }));
    expect(s.training).toBeNull();
  });
});

describe('Agua (página 8)', () => {
  it('A05: 1.050 + 250 = 1.300; deshacer vuelve a 1.050', () => {
    const drinks = [
      { volume_ml: 300, kind: 'water' as const },
      { volume_ml: 250, kind: 'water' as const },
      { volume_ml: 500, kind: 'water' as const },
    ];
    expect(waterTotals(drinks).total).toBe(1050);
    const added = [...drinks, { volume_ml: 250, kind: 'water' as const }];
    expect(waterTotals(added).total).toBe(1300);
    const undone = [...drinks, { volume_ml: 250, kind: 'water' as const, deleted_at: '2026-12-15T18:10:05Z' }];
    expect(waterTotals(undone).total).toBe(1050);
    expect(percent(1050, 1800)).toBe(58);
  });

  it('el tereré tiene su subtotal', () => {
    const t = waterTotals([
      { volume_ml: 500, kind: 'water' },
      { volume_ml: 400, kind: 'terere' },
    ]);
    expect(t).toMatchObject({ total: 900, water: 500, terere: 400 });
  });
});

describe('Comidas y proteína (páginas 9 y 10)', () => {
  it('71 kg × 1,6 g/kg = 113,6 → 115 g', () => {
    expect(proteinGoal(71)).toBe(115);
  });

  it('A07: 300 g de una olla de 1.200 g con 156 g de proteína = 39 g; quedan 48 g', () => {
    const portion = recipePortion({ protein_g: 156, kcal: 2400 }, 1200, 300);
    expect(portion.protein_g).toBe(39);
    expect(portion.kcal).toBe(600);
    const r = remainingProtein(115, 28 + 39, ['merienda', 'cena']);
    expect(r.remaining).toBe(48);
    expect(r.split).toEqual([
      { label: 'merienda', grams: 18 },
      { label: 'cena', grams: 30 },
    ]);
  });

  it('dos chipas (2 × 60 g) aportan 10,8 g de proteína', () => {
    const chipa = BUILTIN_BY_ID.get('builtin:chipa')!;
    const r = itemNutrients(chipa, 2, 'unidad');
    expect(r.grams).toBe(120);
    expect(r.nutrients.protein_g).toBe(10.8);
  });

  it('A08: un valor desconocido marca solo ese total como parcial', () => {
    const t = sumNutrients([
      { nutrients: { protein_g: 20, kcal: 300, fat_g: 10 } },
      { nutrients: { protein_g: 5, kcal: 100, fat_g: null } },
    ]);
    expect(t.totals.protein_g).toBe(25);
    expect(t.partial.protein_g).toBe(false);
    expect(t.partial.fat_g).toBe(true);
  });

  it('una porción sin peso conocido queda desconocida', () => {
    const r = itemNutrients({ basis: '100g', nutrients: { protein_g: 10 } }, 1, 'portion');
    expect(r.grams).toBeNull();
    expect(r.nutrients.protein_g).toBeNull();
  });
});

describe('Discos (página 14)', () => {
  const plates = [
    { mass_g: 5000, qty: 2 },
    { mass_g: 2000, qty: 2 },
  ];

  it('B02: barra de 10 kg + 2 × 5 + 2 × 2 → hasta 24 kg; un disco suelto no habilita 25', () => {
    const loads = barLoadouts(10000, [...plates, { mass_g: 500, qty: 1 }]);
    expect(loads.map((l) => l.total_g)).toEqual([10000, 14000, 20000, 24000]);
    expect(loads.at(-1)!.perSide).toEqual([5000, 2000]);
  });

  it('B03: con dos discos de 0,5 kg aparece 25 kg (4,17 % más)', () => {
    const loads = barLoadouts(10000, [...plates, { mass_g: 500, qty: 2 }]);
    const next = nextAbove(loads, 24000)!;
    expect(next.total_g).toBe(25000);
    expect(Math.round(((next.total_g - 24000) / 24000) * 10000) / 100).toBe(4.17);
    expect(nearestBelow(loads, 23000)!.total_g).toBe(21000);
    expect(formatKg(24500)).toBe('24,5 kg');
  });
});

describe('Horas y jornada', () => {
  it('una cena a las 00:30 cuenta como 24:30 de la jornada anterior', () => {
    expect(minutesInDay('2026-12-16T00:30:00-03:00', '2026-12-15', TZ)).toBe(1470);
    expect(personalDateOf('2026-12-16T00:30:00-03:00', TZ)).toBe('2026-12-15');
    expect(personalDateOf('2026-12-16T08:10:00-03:00', TZ)).toBe('2026-12-16');
  });

  it('ida y vuelta entre minutos e instante', () => {
    const iso = instantAt('2026-12-15', 515, TZ);
    expect(minutesInDay(iso, '2026-12-15', TZ)).toBe(515);
    expect(hhmm(1470)).toBe('00:30');
  });
});
