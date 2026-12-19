// secretScan(files, fingerprintKey) returns findings. Pure: no Express, no database, no clock.
// Code exists only in memory here. Raw secret values never leave this file:
// they are used for the fingerprint and the mask, then dropped.

import { createHmac } from 'node:crypto';
import { SECRET_PATTERNS, MASK } from './secretPatterns.js';
import { SEVERITY, SEVERITY_RANK } from './severity.js';

const MASK_STARS = '****';
const PREFIX_LENGTH = 4;

/** HMAC-SHA256 of "type:value" (SPEC privacy rules). Line endings are normalised first. */
function fingerprintOf(type, value, key) {
  const normalised = value.replace(/\r\n/g, '\n');
  return createHmac('sha256', key).update(`${type}:${normalised}`).digest('hex');
}

/** D17, D28. */
function maskOf(maskStyle, value) {
  return maskStyle === MASK.PREFIX4 ? `${value.slice(0, PREFIX_LENGTH)}${MASK_STARS}` : MASK_STARS;
}

/** Positions where each line starts, so a line number is a binary search. */
function lineStarts(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}

function lineAt(starts, offset) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (starts[mid] <= offset) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}

/** Every match of every pattern in one file, before overlaps are removed. */
function findCandidates(text, fileName) {
  const patterns = SECRET_PATTERNS.filter((pattern) => !pattern.files || pattern.files.test(fileName));
  return patterns.flatMap((pattern) =>
    [...text.matchAll(pattern.regex)]
      .filter((match) => (pattern.accept ? pattern.accept(match) : true))
      .map((match) => {
        const [start, end] = match.indices.groups.value;
        return { pattern, start, end, value: match.groups.value };
      }),
  );
}

/** D18: one finding per piece of text, at its highest severity. */
function keepMostSevere(candidates) {
  const ordered = [...candidates].sort(
    (a, b) =>
      SEVERITY_RANK[b.pattern.severity] - SEVERITY_RANK[a.pattern.severity] || a.start - b.start,
  );
  return ordered.reduce((kept, candidate) => {
    const overlaps = kept.some((k) => candidate.start < k.end && k.start < candidate.end);
    return overlaps ? kept : [...kept, candidate];
  }, []);
}

function scanFile(file, fingerprintKey) {
  const text = file.content;
  const starts = lineStarts(text);
  return keepMostSevere(findCandidates(text, file.name))
    .sort((a, b) => a.start - b.start)
    .map(({ pattern, start, value }) => ({
      kind: 'secret',
      type: pattern.type,
      severity: pattern.severity,
      file: file.name,
      line: lineAt(starts, start),
      masked: maskOf(pattern.mask, value),
      fingerprint: fingerprintOf(pattern.type, value, fingerprintKey),
      fix: pattern.fix,
    }));
}

/**
 * Whether a short piece of text, such as a name or a reason, holds a Critical or High secret.
 * @param {string} text
 */
export function holdsSecret(text) {
  return findCandidates(text, '').some(({ pattern }) => SEVERITY_RANK[pattern.severity] >= SEVERITY_RANK[SEVERITY.HIGH]);
}

/**
 * Scans files for secrets (DESIGN §3).
 * @param {{ name: string, content: string }[]} files
 * @param {string} fingerprintKey FINGERPRINT_KEY from the server settings
 * @returns {{ kind: 'secret', type: string, severity: string, file: string, line: number,
 *   masked: string, fingerprint: string, fix: string }[]} findings, in file order then line order
 */
export function secretScan(files, fingerprintKey) {
  if (typeof fingerprintKey !== 'string' || fingerprintKey === '') {
    throw new TypeError('secretScan needs a fingerprint key');
  }
  if (!Array.isArray(files)) {
    throw new TypeError('secretScan needs a list of files');
  }
  return files.flatMap((file) => scanFile(file, fingerprintKey));
}
