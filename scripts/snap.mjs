// Signs in (optional) and screenshots pages at several widths and themes, using the installed Chrome.
//
// Usage:
//   node scripts/snap.mjs --base=http://localhost:3101 --out=test-artifacts/snaps \
//     [--as=staff --email=owner@example.edu --password=...] [--as=student --id=24300001 --password=...] \
//     [--widths=1440,390] [--themes=light,dark] [--height=900] /dashboard /courses/abc/attendance
//
// Files are named <path-slug>-<width>-<theme>.png. A path may carry a hash fragment or query string.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const paths = args.filter((a) => !a.startsWith('--'));

const base = opt('base', 'http://localhost:3101').replace(/\/$/, '');
const out = resolve(opt('out', 'test-artifacts/snaps'));
const widths = opt('widths', '1440,390').split(',').map(Number);
const themes = opt('themes', 'light,dark').split(',');
const height = Number(opt('height', '900'));
const as = opt('as', '');

if (paths.length === 0) {
  console.error('Give at least one path, for example /dashboard');
  process.exit(1);
}
mkdirSync(out, { recursive: true });

const slug = (p) => (p.replace(/^\//, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'home').slice(0, 80);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  userDataDir: resolve(`test-artifacts/chrome-profile-${process.pid}`),
  args: ['--no-first-run', '--no-default-browser-check'],
});

try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`console error: ${m.text()}`);
  });

  if (as === 'staff' || as === 'student') {
    const loginPath = as === 'staff' ? '/staff/login' : '/';
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${base}${loginPath}`, { waitUntil: 'networkidle0', timeout: 90000 });
    if (as === 'staff') {
      await page.type('input[name="email"]', opt('email', 'owner@example.edu'));
    } else {
      await page.type('input[name="identifier"]', opt('id', ''));
    }
    await page.type('input[name="password"]', opt('password', ''));
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle0', timeout: 90000 }).catch(() => null),
      page.click('button[type="submit"]'),
    ]);
    console.log(`signed in as ${as}, now at ${page.url()}`);
  }

  for (const path of paths) {
    for (const theme of themes) {
      await page.evaluateOnNewDocument((t) => {
        try {
          localStorage.setItem('cp-theme', t);
        } catch {}
      }, theme);
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
      for (const width of widths) {
        await page.setViewport({ width, height, deviceScaleFactor: width < 600 ? 2 : 1 });
        const res = await page.goto(`${base}${path}`, { waitUntil: 'networkidle0', timeout: 90000 });
        const file = resolve(out, `${slug(path)}-${width}-${theme}.png`);
        await page.screenshot({ path: file, fullPage: true });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        console.log(`${res ? res.status() : '?'} ${path} ${width}px ${theme}${overflow ? ' HORIZONTAL-OVERFLOW' : ''} -> ${file}`);
      }
    }
  }
} finally {
  await browser.close();
}
