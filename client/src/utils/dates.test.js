import { it, expect } from 'vitest';
import { daysLate, dueDateRange, formatDay, formatTime, formatTimeWithSeconds } from './dates.js';

it('dueDateRange is today to today + 3 in IST, which changes day at 18:30 UTC', () => {
  expect(dueDateRange(new Date('2026-12-18T18:29:00Z'))).toEqual({ min: '2026-12-18', max: '2026-12-21' });
  expect(dueDateRange(new Date('2026-12-30T18:30:00Z'))).toEqual({ min: '2026-12-31', max: '2027-01-03' });
});

it('daysLate counts calendar days in IST, and is 0 until the due date has passed', () => {
  expect(daysLate('2026-12-18', new Date('2026-12-18T18:29:00Z'))).toBe(0);
  expect(daysLate('2026-12-18', new Date('2026-12-18T18:30:00Z'))).toBe(1);
  expect(daysLate('2026-12-30', new Date('2027-01-02T06:00:00Z'))).toBe(3);
  expect(daysLate('2026-12-21', new Date('2026-12-18T06:00:00Z'))).toBe(0);
});

it('formats a day and an IST time', () => {
  expect(formatDay('2026-12-21')).toBe('21 Dec 2026');
  expect(formatTime('2026-12-18T12:10:00Z')).toBe('18 Dec 2026, 17:40');
  expect(formatTimeWithSeconds('2026-12-18T12:10:05Z')).toBe('18 Dec 2026, 17:40:05');
});
