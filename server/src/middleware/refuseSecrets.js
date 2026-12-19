// Names, owners and reasons are saved and shown again, so they are scanned before that (D38).
import { badRequest } from '../errors.js';
import { holdsSecret } from '../services/secretScan.js';

const MESSAGE = 'This looks like a secret. It would be saved, so remove it and try again.';

/**
 * Refuses a request when any of its texts holds a secret. The text is never echoed.
 * Runs after the shape validators, so anything that is not text has been refused already.
 * @param {(req: import('express').Request) => [field: string, texts: unknown[]][]} pick
 */
export const refuseSecrets = (pick) => (req, res, next) => {
  const found = pick(req).find(([, texts]) => texts.some((text) => typeof text === 'string' && holdsSecret(text)));
  next(found ? badRequest(MESSAGE, found[0]) : undefined);
};

export const projectName = refuseSecrets((req) => [['name', [req.body.name]]]);
export const environmentTexts = refuseSecrets((req) => [
  ['name', [req.params.name]],
  ['keys', req.body.keys.map((key) => key.name)],
]);
export const settingNames = refuseSecrets((req) => [['settings', req.body.settings.map((item) => item.name)]]);
export const fileNames = refuseSecrets((req) => [
  ['files', (req.body.files ?? []).map((file) => file.name)],
  ['removedFiles', req.body.removedFiles ?? []],
]);
export const overrideTexts = refuseSecrets((req) => [
  ['owner', [req.body.owner]],
  ['reason', [req.body.reason]],
]);
