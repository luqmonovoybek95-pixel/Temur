const TASHKENT_TZ = 'Asia/Tashkent';

const WEEKDAYS_UZ = [
  'Yakshanba',
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
] as const;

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

export function getTashkentTimestampMinute(): string {
  const { year, month, day, hour, minute } = getTashkentDateParts();
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

export function getTashkentWeekdayIndex(offsetDays = 0): number {
  const dateStr = getTashkentDateOffset(offsetDays);
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getTashkentWeekdayName(offsetDays = 0): (typeof WEEKDAYS_UZ)[number] {
  return WEEKDAYS_UZ[getTashkentWeekdayIndex(offsetDays)];
}
