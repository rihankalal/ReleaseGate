import { it, expect } from 'vitest';
import { dueDateRange, formatDay, formatTime } from './dates.js';

it('dueDateRange is today to today + 3 in IST, which changes day at 18:30 UTC', () => {
  expect(dueDateRange(new Date('2026-12-18T18:29:00Z'))).toEqual({ min: '2026-12-18', max: '2026-12-21' });
  expect(dueDateRange(new Date('2026-12-30T18:30:00Z'))).toEqual({ min: '2026-12-31', max: '2027-01-03' });
});

it('formats a day and an IST time', () => {
  expect(formatDay('2026-12-21')).toBe('21 Dec 2026');
  expect(formatTime('2026-12-18T12:10:00Z')).toBe('18 Dec 2026, 17:40');
});
