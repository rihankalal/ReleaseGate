// Adding code files and .env files, and their limits.
import {
  AWS,
  button,
  cards,
  check,
  choose,
  env,
  gateAngle,
  js,
  ok,
  page,
  say,
  shot,
  verdict,
} from '../setup.js';

export async function files({ projectUrl }) {
  // Files: drop, limits, .env, same name, paste
  await page.goto(projectUrl);
  await choose('Development', 'Production');
  const drop = (files) => page.evaluate((list) => {
    const data = new DataTransfer();
    for (const [name, size] of list) data.items.add(new File(['x'.repeat(size)], name));
    document.querySelector('.drop').dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  }, files);
  await drop([['a.js', 120 * 1024], ['b.js', 10], ['big.js', 201 * 1024], ['.env', 5]]);
  await page.getByText('2 of 20 files').waitFor();
  ok('dropped files are counted with their size', (await page.locator('.file-count').innerText()) === '2 of 20 files · 121 KB of 1 MB', await page.locator('.file-count').innerText());
  ok('too big and .env are refused by name', (await page.getByText('big.js is 201 KB').isVisible()) && (await page.getByText('.env was not added').isVisible()));
  await shot('project-files');
  await drop(Array.from({ length: 19 }, (_, i) => [`f${i}.js`, 1]));
  await page.getByText('f18.js was not added. A check takes at most 20 files.').waitFor();
  ok('the 21st file is refused', (await page.locator('.file-count').innerText()).startsWith('20 of 20'));
  await page.goto(projectUrl);
  await choose('Development', 'Production');
  await page.getByLabel('Choose files').setInputFiles(js('index.js', 'let a = 1'));
  await page.getByText('1 of 20 files').waitFor();
  await page.getByLabel('Choose files').setInputFiles(js('index.js', 'let a = 2'));
  await page.getByText('Replaced index.js').waitFor();
  await page.getByText('Paste code instead').click();
  await page.getByLabel('Code', { exact: true }).fill('x');
  await page.getByText('Paste code instead').click();
  await button('Run check').click();
  await page.getByText('Give the pasted code a file name').waitFor();
  ok('a closed paste box opens to show its error', await page.getByLabel('File name').isVisible());
  await page.getByLabel('File name').fill('src/p.js');
  await page.getByLabel('Code', { exact: true }).fill(`k = "${AWS}"`);
  await page.getByLabel('Deleted files').fill('old.js');
  await button('Run check').click();
  await verdict('Blocked');
  await page.getByText('AWS access key ID in src/p.js line 1').waitFor();
  ok('AC-56 pasted code is checked even if not added to the list', await page.getByText('old.js').isVisible());

  await page.goto(`${projectUrl}/environments`);
  await page.getByLabel('Choose a .env file').setInputFiles({ name: '.env', mimeType: 'text/plain', buffer: Buffer.from('ONLY=1') });
  await page.getByText('1 setting:').waitFor();
  await page.getByLabel('Environment name').fill('Staging');
  await button('Save environment').click();
  await page.getByText('Saved Staging').waitFor();
  await page.getByLabel('Environment name').fill('staging');
  await button('Save with no settings').click();
  await page.getByText('Saved staging with 0 settings').waitFor();
  await page.getByLabel('ONLY is required').click();
  await page.waitForFunction(() => !document.querySelector('[aria-label="ONLY is required"]').checked);
  ok('uploaded .env, emptied environment, setting made optional', true);
  await env('Production', 'API_KEY=x\nDB_URL=y');
  await page.goto(projectUrl);
  await check('const a = 1;');
  await verdict('Safe');
  await page.waitForTimeout(600);
  ok('MW-6 filling DB_URL closes the debt: Safe, gate raised', (await gateAngle()) === -78);
  say('cards', JSON.stringify(await cards()));
  await shot('result-safe');
}
