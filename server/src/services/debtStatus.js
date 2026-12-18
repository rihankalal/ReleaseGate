// Names shared by the Debt model and the pure debt rules, which must not import Mongoose.

export const DEBT_STATUS = Object.freeze({ OPEN: 'open', CLOSED: 'closed' });

export const CLOSE_REASON = Object.freeze({
  FIXED: 'fixed',
  FILE_REMOVED: 'file_removed',
  SETTING_REMOVED: 'setting_removed',
});
