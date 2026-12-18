// Severity names and their order, shared by every service.
export const SEVERITY = Object.freeze({
  CRITICAL: 'critical',
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
});

// Higher number = more severe. Used to keep the most severe of overlapping matches (D18).
export const SEVERITY_RANK = Object.freeze({
  [SEVERITY.CRITICAL]: 4,
  [SEVERITY.HIGH]: 3,
  [SEVERITY.MEDIUM]: 2,
  [SEVERITY.LOW]: 1,
});
