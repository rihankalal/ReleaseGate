import { describe, it, expect } from 'vitest';
import {
  addFiles,
  fileProblem,
  filesWithOpenDebt,
  formatSize,
  MAX_FILE_BYTES,
  readRemovedFiles,
  requestBytes,
} from './checkFiles.js';

it('readRemovedFiles trims, and drops blank lines and repeats', () => {
  expect(readRemovedFiles(' a.js \r\n\nsrc/b.js\na.js')).toEqual(['a.js', 'src/b.js']);
  expect(readRemovedFiles('  ')).toEqual([]);
});

it('formatSize uses KB, then MB', () => {
  expect([0, 1, 1024, 120 * 1024, 1024 * 1024, 1.5 * 1024 * 1024].map(formatSize)).toEqual([
    '0 KB',
    '1 KB',
    '1 KB',
    '120 KB',
    '1 MB',
    '1.5 MB',
  ]);
});

describe('fileProblem', () => {
  it.each(['.env', '.env.production', '.ENV', 'server/.env', 'prod.env'])('refuses %s, so its values are never sent', (name) => {
    expect(fileProblem({ name, size: 10 })).toMatch(/\.env/i);
  });

  it('allows exactly 200 KB and refuses one byte more', () => {
    expect(fileProblem({ name: 'a.js', size: MAX_FILE_BYTES })).toBeNull();
    expect(fileProblem({ name: 'a.js', size: MAX_FILE_BYTES + 1 })).toMatch(/limit is 200 KB/);
  });

  it('allows a code file with env in its name', () => {
    expect(fileProblem({ name: 'src/parse.env.js', size: 10 })).toBeNull();
  });
});

describe('addFiles', () => {
  const file = (name, content = 'x') => ({ name, content });

  it('replaces a file with the same name and leaves the input unchanged', () => {
    const files = [file('a.js', '1')];
    expect(addFiles(files, [file('a.js', '2'), file('b.js', '3')])).toEqual({
      files: [file('a.js', '2'), file('b.js', '3')],
      errors: [],
    });
    expect(files).toEqual([file('a.js', '1')]);
  });

  it('keeps 20 files and names the ones left out', () => {
    const many = Array.from({ length: 22 }, (_, i) => file(`f${i}.js`));
    const { files, errors } = addFiles([], many);
    expect(files).toHaveLength(20);
    expect(errors.map((message) => message.split(' ')[0])).toEqual(['f20.js', 'f21.js']);
  });

  it('a full list can still replace a file it already has', () => {
    const full = addFiles([], Array.from({ length: 20 }, (_, i) => file(`f${i}.js`))).files;
    const { files, errors } = addFiles(full, [file('f3.js', 'new')]);
    expect(errors).toEqual([]);
    expect(files[3].content).toBe('new');
  });

  it('stops before the request would pass 1 MB, and still takes a smaller file', () => {
    const big = Array.from({ length: 6 }, (_, i) => file(`big${i}.js`, 'x'.repeat(190 * 1024)));
    const { files, errors } = addFiles([], [...big, file('small.js')]);
    expect(files.map((each) => each.name)).toEqual(['big0.js', 'big1.js', 'big2.js', 'big3.js', 'big4.js', 'small.js']);
    expect(errors).toHaveLength(1);
  });

  it('counts the size as it is sent: quotes and new lines take two bytes', () => {
    expect(requestBytes([file('a.js', '"\n')])).toBe(JSON.stringify([file('a.js', '"\n')]).length);
    expect(requestBytes([])).toBe(0);
  });
});

it('filesWithOpenDebt lists files of open secret debt once', () => {
  const secret = (status, ...names) => ({ status, location: { files: names.map((file) => ({ file, line: 1 })) } });
  const env = { status: 'open', location: { targetEnvId: 't', setting: 'DB_URL' } };
  expect(filesWithOpenDebt([secret('open', 'a.js', 'b.js'), secret('open', 'b.js'), secret('closed', 'c.js'), env])).toEqual([
    'a.js',
    'b.js',
  ]);
});
