export interface WorkingDayRule {
  day_of_week: number; // 0 = Sunday, 1 = Monday ... 6 = Saturday
  day_name: string;
  is_open: number;
  open_time: string; // "08:00"
  close_time: string; // "20:00"
  lunch_start: string | null;
  lunch_end: string | null;
}

export interface HolidayRule {
  id?: number;
  date: string; // "YYYY-MM-DD"
  title: string;
  type: 'holiday' | 'emergency_closure' | 'special_open';
  open_time: string | null;
  close_time: string | null;
}

function parseHHMM(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  return (isNaN(h) ? 8 : h) * 60 + (isNaN(m) ? 0 : m);
}

function formatDateYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDayIntervals(
  date: Date,
  workingHours: WorkingDayRule[],
  holidays: HolidayRule[]
): Array<[number, number]> {
  const ymd = formatDateYMD(date);
  const holiday = holidays.find((h) => h.date === ymd);

  if (holiday) {
    if (holiday.type === 'holiday' || holiday.type === 'emergency_closure') {
      return [];
    }
    if (holiday.type === 'special_open' && holiday.open_time && holiday.close_time) {
      return [[parseHHMM(holiday.open_time), parseHHMM(holiday.close_time)]];
    }
  }

  const dow = date.getDay();
  const rule = workingHours.find((w) => w.day_of_week === dow);
  if (!rule || !rule.is_open) return [];

  const openMin = parseHHMM(rule.open_time);
  const closeMin = parseHHMM(rule.close_time);
  if (closeMin <= openMin) return [];

  if (rule.lunch_start && rule.lunch_end) {
    const lStart = parseHHMM(rule.lunch_start);
    const lEnd = parseHHMM(rule.lunch_end);
    if (lStart > openMin && lEnd < closeMin && lEnd > lStart) {
      return [
        [openMin, lStart],
        [lEnd, closeMin],
      ];
    }
  }

  return [[openMin, closeMin]];
}

export function isBusinessOpenAt(
  date: Date,
  workingHours: WorkingDayRule[],
  holidays: HolidayRule[]
): boolean {
  const intervals = getDayIntervals(date, workingHours, holidays);
  const currentMin = date.getHours() * 60 + date.getMinutes();
  return intervals.some(([start, end]) => currentMin >= start && currentMin < end);
}

export function calculateWorkingSchedule(
  submittedAt: Date,
  durationMinutes: number,
  workingHours: WorkingDayRule[],
  holidays: HolidayRule[],
  isUrgent = false
): {
  workStartAt: string;
  estimatedCompletionAt: string;
  effectiveDurationMinutes: number;
  isCurrentlyOpen: boolean;
} {
  const safeDuration = Math.max(5, Math.round(isUrgent ? durationMinutes * 0.55 : durationMinutes));
  const isCurrentlyOpen = isBusinessOpenAt(submittedAt, workingHours, holidays);

  let cursorDay = new Date(submittedAt.getFullYear(), submittedAt.getMonth(), submittedAt.getDate());
  let cursorMin = submittedAt.getHours() * 60 + submittedAt.getMinutes();
  let workStartDate: Date | null = null;
  let remaining = safeDuration;

  // Walk at most 60 calendar days forward to prevent infinite loops if all days closed
  for (let dayOffset = 0; dayOffset < 60; dayOffset++) {
    const dayDate = new Date(cursorDay);
    dayDate.setDate(cursorDay.getDate() + dayOffset);
    const intervals = getDayIntervals(dayDate, workingHours, holidays);

    let minPointer = dayOffset === 0 ? cursorMin : 0;

    for (const [start, end] of intervals) {
      if (minPointer >= end) continue;
      const effectiveStart = Math.max(minPointer, start);

      if (!workStartDate) {
        workStartDate = new Date(
          dayDate.getFullYear(),
          dayDate.getMonth(),
          dayDate.getDate(),
          Math.floor(effectiveStart / 60),
          effectiveStart % 60,
          0,
          0
        );
      }

      const available = end - effectiveStart;
      if (remaining <= available) {
        const finishMin = effectiveStart + remaining;
        const finishDate = new Date(
          dayDate.getFullYear(),
          dayDate.getMonth(),
          dayDate.getDate(),
          Math.floor(finishMin / 60),
          finishMin % 60,
          0,
          0
        );
        return {
          workStartAt: workStartDate.toISOString(),
          estimatedCompletionAt: finishDate.toISOString(),
          effectiveDurationMinutes: safeDuration,
          isCurrentlyOpen,
        };
      } else {
        remaining -= available;
        minPointer = end;
      }
    }
  }

  // Fallback if business is closed for >60 days
  const fallbackStart = workStartDate || submittedAt;
  const fallbackEnd = new Date(fallbackStart.getTime() + safeDuration * 60000);
  return {
    workStartAt: fallbackStart.toISOString(),
    estimatedCompletionAt: fallbackEnd.toISOString(),
    effectiveDurationMinutes: safeDuration,
    isCurrentlyOpen,
  };
}

export function calculateRemainingWorkingMinutes(
  now: Date,
  deadline: Date,
  workingHours: WorkingDayRule[],
  holidays: HolidayRule[]
): { remainingWorkingMinutes: number; isOverdue: boolean } {
  if (now >= deadline) {
    return { remainingWorkingMinutes: 0, isOverdue: true };
  }

  let total = 0;
  const startDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endDay = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate());
  const diffDays = Math.min(60, Math.ceil((endDay.getTime() - startDay.getTime()) / 86400000));

  for (let d = 0; d <= diffDays; d++) {
    const dayDate = new Date(startDay);
    dayDate.setDate(startDay.getDate() + d);
    const intervals = getDayIntervals(dayDate, workingHours, holidays);
    const minBound = d === 0 ? now.getHours() * 60 + now.getMinutes() : 0;
    const maxBound = d === diffDays ? deadline.getHours() * 60 + deadline.getMinutes() : 24 * 60;

    for (const [s, e] of intervals) {
      const a = Math.max(s, minBound);
      const b = Math.min(e, maxBound);
      if (b > a) total += b - a;
    }
  }

  return { remainingWorkingMinutes: total, isOverdue: false };
}
