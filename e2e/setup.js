// Starts the built client and the API on a throwaway *_test database, opens headless Chrome,
// and gives the walk-through its helpers. Nothing here touches your development data.
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const need = createRequire(here('../server/package.json'));
const express = need('express');
export const mongoose = (await import(pathToFileURL(need.resolve('mongoose')).href)).default;
const mod = (path) => import(new URL(`../server/src/${path}`, import.meta.url).href);
export const KEY = 'ui-check-only-key-0123456789abcdef0123';
export const OUT = here('./shots/');
mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const DIST = here('../client/dist/');
const TEST_REQUESTS_PER_MINUTE = 100_000; // one browser does minutes of clicking in seconds

// The server logs each request. They are collected, so the run can prove they hold no code or values.
export const logs = [];
const realLog = console.log;
console.log = (...parts) => logs.push(parts.join(' '));
export const say = (...parts) => realLog(...parts);
let bad = 0;
export const failures = () => bad;
export const fail = () => (bad += 1);
export const ok = (name, passed, extra = '') => {
  if (!passed) fail();
  say(`${passed ? 'PASS' : 'FAIL'} ${name}${passed ? '' : ' ' + extra}`);
};

const { createApp } = await mod('app.js');
const { connectDb } = await mod('db.js');
export const { seedDemo } = await mod('seed/demo.js');
export const { todayIST } = await mod('services/clock.js');
export const dbName = `releasegate_ui${randomBytes(6).toString('hex')}_test`;
await connectDb(`${process.env.E2E_MONGODB ?? 'mongodb://127.0.0.1:27018'}/${dbName}`);
const api = createApp({ fingerprintKey: KEY, requestsPerMinute: TEST_REQUESTS_PER_MINUTE });
const web = express();
web.use((req, res, next) => (req.path.startsWith('/api') ? api(req, res, next) : next()));
web.use(express.static(DIST));
web.use((req, res) => res.sendFile('index.html', { root: DIST }));
export const server = await new Promise((resolve) => {
  const listening = web.listen(0, '127.0.0.1', () => resolve(listening));
});
export const base = `http://127.0.0.1:${server.address().port}`;

// Uses the Chrome already installed on the machine.
export const browser = await chromium.launch({ channel: 'chrome', headless: true });
export const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
page.setDefaultTimeout(6000);
export const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('console', (m) => m.type() === 'error' && pageErrors.push(m.text()));
export const bodies = [];
page.on('request', (r) => r.postData() && bodies.push(r.postData()));

export const shot = async (name) => {
  for (const [label, width] of [['laptop', 1280], ['phone', 390]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(550);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`${name} fits ${label}`, over <= 0, `overflows by ${over}px`);
    const gate = await page.evaluate(() => {
      const q = (s) => document.querySelector(s)?.getBoundingClientRect();
      const arm = q('.gate-arm'), box = q('section.verdict'), text = q('section.verdict h1');
      const b = q('.gate-badge'); const d = q('.gate-drawing');
      const inCircle = (x, y) => Math.hypot(x - (b.left + b.width / 2), y - (b.top + b.height / 2)) <= b.width / 2 + 6;
      return !arm || (b.top >= box.top && b.bottom <= box.bottom && b.left >= box.left && (b.right <= text.left || b.bottom <= text.top) && Math.abs(d.left + d.width / 2 - b.left - b.width / 2) < 4 && Math.abs(d.top + d.height / 2 - b.top - b.height / 2) < 4 && inCircle(d.left, d.bottom) && inCircle(d.right, d.top + 4));
    });
    if (!gate) ok(`${name} gate stays in its panel on ${label}`, false);
    await page.evaluate(AXE);
    const found = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
    ok(`${name} axe on ${label}`, found.violations.length === 0, JSON.stringify(found.violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.html.slice(0, 110) + ' ' + (n.any[0]?.message ?? ''))]), null, 1));
    await page.screenshot({ path: `${OUT}${name}-${label}.png`, fullPage: true });
    if (label === 'phone') {
      const narrow = await page.evaluate(() => [...document.querySelectorAll('button, .button')].filter((e) => !e.closest('.chips') && e.offsetParent).filter((e) => {
        const p = e.parentElement, c = getComputedStyle(p), room = p.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
        return e.getBoundingClientRect().width < room - 1;
      }).map((e) => e.innerText));
      ok(`${name} buttons are full width on phone`, narrow.length === 0, narrow.join(', '));
      const cardsX = await page.evaluate(() => new Set([...document.querySelectorAll('.card')].map((e) => Math.round(e.getBoundingClientRect().left))).size);
      ok(`${name} cards stack on phone`, cardsX <= 1);
    }
    if (label === 'laptop') await page.screenshot({ path: `${OUT}${name}-view.png` });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
};
export const verdict = (text) => page.getByRole('heading', { level: 1, name: text, exact: true }).waitFor();
export const VALUE = 'super' + 'SecretValue42';
export const AWS = 'AKIA' + 'Q7RX2M9T' + 'K4LP8VWZ';
export const RANDOM = 'kX9pQ2mZ' + '7vR4tL8w' + 'N3bY6cH1' + 'jF5gD0sA';
export const js = (name, text) => ({ name, mimeType: 'text/javascript', buffer: Buffer.from(text) });
export const button = (name) => page.getByRole('button', { name, exact: true });
export const fillEnv = async (name, text) => {
  await page.getByLabel('Environment name').fill(name);
  await page.getByLabel('.env contents').focus();
  await page.getByLabel('.env contents').fill(text);
  await button('Save environment').click();
};
export const env = async (name, text) => { await fillEnv(name, text); await page.getByText(`Saved ${name} with`).waitFor(); };
export const choose = async (from, to) => {
  await page.getByLabel('Compare from').selectOption({ label: from });
  await page.getByLabel('Releasing to').selectOption({ label: to });
};
export const check = async (code, from = 'Development', to = 'Production') => {
  await choose(from, to);
  if (code !== null) {
    await page.getByLabel('Choose files').setInputFiles(js('app.js', code));
    await page.getByText('1 of 20 files').waitFor();
  }
  await button('Run check').click();
};
export const cards = async () => (await page.locator('.card').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
export const gateAngle = () => page.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.gate-arm')).transform); return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI); });
