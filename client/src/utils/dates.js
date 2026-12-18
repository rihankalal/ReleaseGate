// Dates as people read them. The server decides which due dates are allowed (D6);
// dueDateRange only sets the limits of the date picker.

const TIME_ZONE = 'Asia/Kolkata';
const MAX_DEBT_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

const ISO_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const DAY_TIME_OPTIONS = {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
};
const DAY_TIME = new Intl.DateTimeFormat('en-GB', DAY_TIME_OPTIONS);
const DAY_TIME_SECONDS = new Intl.DateTimeFormat('en-GB', { ...DAY_TIME_OPTIONS, second: '2-digit' });

/** @returns {{ min: string, max: string }} YYYY-MM-DD, today to today + 3 in IST (no DST there) */
export function dueDateRange(now = new Date()) {
  return {
    min: ISO_DAY.format(now),
    max: ISO_DAY.format(new Date(now.getTime() + MAX_DEBT_DAYS * DAY_MS)),
  };
}

/** "2026-12-21" -> "21 Dec 2026" */
export const formatDay = (date) => DAY.format(new Date(`${date}T00:00:00Z`));

/** Whole days since the due date ended, in IST. Both are calendar days, so the time of day never matters. */
export const daysLate = (dueDate, now = new Date()) =>
  Math.max(0, Math.round((Date.parse(ISO_DAY.format(now)) - Date.parse(dueDate)) / DAY_MS));

/** An ISO time -> "18 Dec 2026, 17:40" in IST */
export const formatTime = (iso) => DAY_TIME.format(new Date(iso));

/** The same with seconds, to tell apart two checks run in one minute. */
export const formatTimeWithSeconds = (iso) => DAY_TIME_SECONDS.format(new Date(iso));
