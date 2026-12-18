// Words shown for the server's type, severity and reason names.

const FINDING_LABELS = Object.freeze({
  aws_access_key_id: 'AWS access key ID',
  private_key: 'Private key',
  github_token: 'GitHub token',
  stripe_live_key: 'Stripe live secret key',
  slack_token: 'Slack token',
  google_api_key: 'Google API key',
  hardcoded_password: 'Hardcoded password',
  random_string: 'Random-looking string',
  missing_or_blank: 'Missing or blank setting',
  optional_missing: 'Optional setting missing',
  extra_in_target: 'Extra setting in target',
});

export const findingLabel = (type) => FINDING_LABELS[type] ?? type;

export const VERDICT_LABELS = Object.freeze({
  blocked: 'Blocked',
  released_with_debt: 'Released with debt',
  safe: 'Safe',
});

export const CLOSE_REASON_LABELS = Object.freeze({
  fixed: 'Fixed',
  file_removed: 'File removed',
  setting_removed: 'Setting no longer used',
});

/** "1 file", "2 files" */
export const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
