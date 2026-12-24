export const DEFAULT_CAMPAIGN_TIMEZONE = 'America/Sao_Paulo';

const FORMATTERS = new Map<string, Intl.DateTimeFormat>();

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = FORMATTERS.get(timeZone);
  if (cached) return cached;
  const created = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  FORMATTERS.set(timeZone, created);
  return created;
}

export function isValidTimezone(value: string): boolean {
  if (value.trim().length === 0) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(value: string | null | undefined, fallback = DEFAULT_CAMPAIGN_TIMEZONE): string {
  const trimmed = value?.trim() ?? '';
  if (trimmed.length > 0 && isValidTimezone(trimmed)) return trimmed;
  return fallback;
}

function partsOf(date: Date, timeZone: string): ZonedParts {
  const parts = formatterFor(timeZone).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((part) => part.type === type)?.value ?? '0';
    return Number.parseInt(found, 10);
  };
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour') % 24,
    minute: read('minute'),
    second: read('second'),
  };
}

export function offsetMinutes(date: Date, timeZone: string): number {
  const parts = partsOf(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - truncated) / 60_000);
}

export function offsetLabel(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  const hours = Math.floor(absolute / 60);
  const rest = absolute % 60;
  return `${sign}${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export function zonedDate(date: Date, timeZone: string): string {
  const parts = partsOf(date, timeZone);
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function instantAt(day: string, hour: number, minute: number, second: number, timeZone: string): Date {
  const [year, month, dayOfMonth] = day.split('-').map((piece) => Number.parseInt(piece, 10));
  const wall = Date.UTC(year, month - 1, dayOfMonth, hour, minute, second);
  let instant = new Date(wall - offsetMinutes(new Date(wall), timeZone) * 60_000);
  instant = new Date(wall - offsetMinutes(instant, timeZone) * 60_000);
  return instant;
}

function zonedIso(day: string, hour: number, minute: number, second: number, timeZone: string): string {
  const instant = instantAt(day, hour, minute, second, timeZone);
  const clock = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;
  return `${day}T${clock}${offsetLabel(offsetMinutes(instant, timeZone))}`;
}

export function startOfDayIso(date: Date, timeZone: string): string {
  return zonedIso(zonedDate(date, timeZone), 0, 0, 0, timeZone);
}

export function endOfDayIso(date: Date, timeZone: string): string {
  return zonedIso(zonedDate(date, timeZone), 23, 59, 59, timeZone);
}

export function startOfDayInstant(date: Date, timeZone: string): Date {
  return instantAt(zonedDate(date, timeZone), 0, 0, 0, timeZone);
}

export function endOfDayInstant(date: Date, timeZone: string): Date {
  return instantAt(zonedDate(date, timeZone), 23, 59, 59, timeZone);
}

export function daysInWindow(startsAt: Date, endsAt: Date, timeZone: string): number {
  const start = startOfDayInstant(startsAt, timeZone).getTime();
  const end = startOfDayInstant(endsAt, timeZone).getTime();
  const span = Math.round((end - start) / 86_400_000) + 1;
  return Math.max(1, span);
}
