import { DateTime } from 'luxon';

const LOCALE = 'es-PY';

export function fmtInt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return Math.round(n).toLocaleString(LOCALE);
}

export function fmtNum(n: number | null | undefined, decimals = 1): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString(LOCALE, { maximumFractionDigits: decimals });
}

export function fmtMl(n: number | null | undefined): string {
  return `${fmtInt(n)} ml`;
}

export function fmtG(n: number | null | undefined): string {
  return `${fmtNum(n, 0)} g`;
}

const WEEKDAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

export function weekdayName(localDate: string): string {
  return WEEKDAY_NAMES[DateTime.fromISO(localDate).weekday - 1];
}

/** "martes 15 de diciembre" */
export function longDate(localDate: string): string {
  return DateTime.fromISO(localDate).setLocale('es').toFormat("cccc d 'de' LLLL");
}

/** "15/12" */
export function shortDate(localDate: string): string {
  return DateTime.fromISO(localDate).toFormat('dd/LL');
}

export function timeOfInstant(iso: string | null | undefined, tz: string): string {
  if (!iso) return '—';
  return DateTime.fromISO(iso).setZone(tz).toFormat('HH:mm');
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return 'nunca';
  const diff = (Date.now() - Date.parse(iso)) / 60000;
  if (diff < 1) return 'recién';
  if (diff < 60) return `hace ${Math.round(diff)} min`;
  if (diff < 60 * 24) return `hace ${Math.round(diff / 60)} h`;
  return DateTime.fromISO(iso).setLocale('es').toFormat("d 'de' LLL, HH:mm");
}

export function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
