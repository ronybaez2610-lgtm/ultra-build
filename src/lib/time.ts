import { DateTime } from 'luxon';

export const DEFAULT_TZ = 'America/Asuncion';
/** Antes de esta hora, lo que pasa sigue perteneciendo a la jornada anterior. */
export const DAY_CUTOFF_MIN = 4 * 60;

export function deviceTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TZ;
  } catch {
    return DEFAULT_TZ;
  }
}

export function nowISO(): string {
  return new Date().toISOString();
}

/** Fecha local (AAAA-MM-DD) de un instante en una zona. */
export function localDateOf(instantISO: string, tz: string): string {
  return DateTime.fromISO(instantISO).setZone(tz).toISODate()!;
}

/** Jornada personal: lo que pasa antes de las 04:00 cuenta para el día anterior. */
export function personalDateOf(instantISO: string, tz: string, cutoffMin = DAY_CUTOFF_MIN): string {
  return DateTime.fromISO(instantISO).setZone(tz).minus({ minutes: cutoffMin }).toISODate()!;
}

export function todayPersonal(tz: string, cutoffMin = DAY_CUTOFF_MIN): string {
  return personalDateOf(nowISO(), tz, cutoffMin);
}

/**
 * Minutos de reloj desde la medianoche de `localDate` hasta el instante.
 * Después de medianoche da más de 1440 (00:30 del día siguiente = 1470).
 */
export function minutesInDay(instantISO: string, localDate: string, tz: string): number {
  const t = DateTime.fromISO(instantISO).setZone(tz);
  const base = DateTime.fromISO(localDate, { zone: tz }).startOf('day');
  const dayDiff = Math.round(t.startOf('day').diff(base, 'days').days);
  return dayDiff * 1440 + t.hour * 60 + t.minute;
}

/** Instante (ISO UTC) para una hora de reloj de la jornada `localDate`. */
export function instantAt(localDate: string, minutes: number, tz: string): string {
  const dayOffset = Math.floor(minutes / 1440);
  const m = minutes - dayOffset * 1440;
  return DateTime.fromISO(localDate, { zone: tz })
    .startOf('day')
    .plus({ days: dayOffset })
    .set({ hour: Math.floor(m / 60), minute: m % 60, second: 0, millisecond: 0 })
    .toUTC()
    .toISO()!;
}

/** 1 = lunes … 7 = domingo */
export function weekdayOf(localDate: string): number {
  return DateTime.fromISO(localDate).weekday;
}

export function addDays(localDate: string, days: number): string {
  return DateTime.fromISO(localDate).plus({ days }).toISODate()!;
}

/** "08:35" → 515 */
export function parseHHMM(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** 515 → "08:35"; 1470 → "00:30" */
export function hhmm(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function minutesNow(localDate: string, tz: string): number {
  return minutesInDay(nowISO(), localDate, tz);
}
