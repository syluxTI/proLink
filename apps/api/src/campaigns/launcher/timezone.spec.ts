import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMPAIGN_TIMEZONE,
  daysInWindow,
  endOfDayIso,
  isValidTimezone,
  normalizeTimezone,
  offsetLabel,
  offsetMinutes,
  startOfDayIso,
  zonedDate,
} from './timezone.js';

const SAO_PAULO = 'America/Sao_Paulo';
const TOKYO = 'Asia/Tokyo';

describe('timezone helpers', () => {
  it('reads the local calendar day of an instant', () => {
    expect(zonedDate(new Date('2026-12-26T03:00:00Z'), SAO_PAULO)).toBe('2026-12-26');
    expect(zonedDate(new Date('2026-12-26T02:59:00Z'), SAO_PAULO)).toBe('2026-12-25');
  });

  it('recovers the day the advertiser picked in a far timezone', () => {
    const tokyoMidnight = new Date('2026-12-25T15:00:00Z');
    expect(zonedDate(tokyoMidnight, TOKYO)).toBe('2026-12-26');
    expect(zonedDate(tokyoMidnight, SAO_PAULO)).toBe('2026-12-25');
  });

  it('anchors the start and the end of the day with the right offset', () => {
    const start = new Date('2026-12-26T03:00:00Z');
    expect(startOfDayIso(start, SAO_PAULO)).toBe('2026-12-26T00:00:00-03:00');
    expect(endOfDayIso(start, SAO_PAULO)).toBe('2026-12-26T23:59:59-03:00');
    expect(startOfDayIso(new Date('2026-12-25T15:00:00Z'), TOKYO)).toBe('2026-12-26T00:00:00+09:00');
  });

  it('computes the offset in minutes', () => {
    expect(offsetMinutes(new Date('2026-12-26T03:00:00Z'), SAO_PAULO)).toBe(-180);
    expect(offsetMinutes(new Date('2026-12-26T03:00:00Z'), TOKYO)).toBe(540);
    expect(offsetMinutes(new Date('2026-12-26T03:00:00Z'), 'UTC')).toBe(0);
  });

  it('formats the offset label', () => {
    expect(offsetLabel(-180)).toBe('-03:00');
    expect(offsetLabel(540)).toBe('+09:00');
    expect(offsetLabel(-330)).toBe('-05:30');
    expect(offsetLabel(0)).toBe('+00:00');
  });

  it('counts the days of the window inclusive', () => {
    const start = new Date('2026-12-26T03:00:00Z');
    const end = new Date('2027-01-10T03:00:00Z');
    expect(daysInWindow(start, end, SAO_PAULO)).toBe(16);
    expect(daysInWindow(start, start, SAO_PAULO)).toBe(1);
  });

  it('falls back to the default timezone when the stored value is unusable', () => {
    expect(normalizeTimezone(null)).toBe(DEFAULT_CAMPAIGN_TIMEZONE);
    expect(normalizeTimezone('   ')).toBe(DEFAULT_CAMPAIGN_TIMEZONE);
    expect(normalizeTimezone('Mars/Olympus')).toBe(DEFAULT_CAMPAIGN_TIMEZONE);
    expect(normalizeTimezone(TOKYO)).toBe(TOKYO);
  });

  it('validates IANA names', () => {
    expect(isValidTimezone(SAO_PAULO)).toBe(true);
    expect(isValidTimezone('Nope/Nope')).toBe(false);
    expect(isValidTimezone('')).toBe(false);
  });
});
