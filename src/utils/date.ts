import type { Weekday } from '../types';

const TASHKENT_TZ = 'Asia/Tashkent';

export const WEEKDAYS_UZ: Weekday[] = [
  'Yakshanba',
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
];

const MONTHS_UZ_SHORT = [
  'Yan',
  'Fev',
  'Mar',
  'Apr',
  'May',
  'Iyun',
  'Iyul',
  'Avg',
  'Sen',
  'Okt',
  'Noy',
  'Dek',
];

export function getTashkentDateParts(date: Date = new Date()): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TASHKENT_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return {
    year: map.year || '2026',
    month: map.month || '01',
    day: map.day || '01',
    hour: map.hour === '24' ? '00' : map.hour || '00',
    minute: map.minute || '00',
  };
}

export function getTashkentToday(): string {
  const { year, month, day } = getTashkentDateParts();
  return `${year}-${month}-${day}`;
}

export function getTashkentDateOffset(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const { year, month, day } = getTashkentDateParts(d);
  return `${year}-${month}-${day}`;
}

export function getTashkentWeekdayIndex(offsetDays = 0): number {
  const dateStr = getTashkentDateOffset(offsetDays);
  const [y, m, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day)).getUTCDay();
}

export function getTashkentWeekdayName(offsetDays = 0): Weekday {
  return WEEKDAYS_UZ[getTashkentWeekdayIndex(offsetDays)];
}

export function getWeekdayNameFromYMD(dateStr: string): Weekday {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return getTashkentWeekdayName(0);
  }
  const [y, m, d] = parts;
  return WEEKDAYS_UZ[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export function getMonthShortAndDayFromYMD(dateStr: string): { monthShort: string; day: string } {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { monthShort: '—', day: '—' };
  }
  const [, m, d] = parts;
  return {
    monthShort: MONTHS_UZ_SHORT[(m - 1 + 12) % 12] || '—',
    day: String(d),
  };
}
