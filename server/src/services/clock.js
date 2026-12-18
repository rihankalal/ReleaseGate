// The only place the server reads the clock (DESIGN §3, D6, D24).
// "Today" is always the calendar date in IST, as YYYY-MM-DD.

export const RELEASE_TIME_ZONE = 'Asia/Kolkata';

// en-CA formats dates as YYYY-MM-DD.
const IST_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: RELEASE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * @param {Date} [now] defaults to the real clock; tests pass a fixed Date
 * @returns {string} today's date in IST, as YYYY-MM-DD
 */
export function todayIST(now = new Date()) {
  return IST_DATE.format(now);
}
