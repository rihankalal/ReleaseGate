import { it, expect } from 'vitest';
import { filesWithOpenDebt, mergeFiles, readRemovedFiles } from './checkFiles.js';

it('readRemovedFiles trims, and drops blank lines and repeats', () => {
  expect(readRemovedFiles(' a.js \r\n\nsrc/b.js\na.js')).toEqual(['a.js', 'src/b.js']);
  expect(readRemovedFiles('  ')).toEqual([]);
});

it('mergeFiles replaces a file with the same name and leaves the input unchanged', () => {
  const files = [{ name: 'a.js', content: '1' }];
  expect(mergeFiles(files, [{ name: 'a.js', content: '2' }, { name: 'b.js', content: '3' }])).toEqual([
    { name: 'a.js', content: '2' },
    { name: 'b.js', content: '3' },
  ]);
  expect(files).toEqual([{ name: 'a.js', content: '1' }]);
});

it('filesWithOpenDebt lists files of open secret debt once', () => {
  const secret = (status, ...names) => ({ status, location: { files: names.map((file) => ({ file, line: 1 })) } });
  const env = { status: 'open', location: { targetEnvId: 't', setting: 'DB_URL' } };
  expect(filesWithOpenDebt([secret('open', 'a.js', 'b.js'), secret('open', 'b.js'), secret('closed', 'c.js'), env])).toEqual([
    'a.js',
    'b.js',
  ]);
});
