// Screenshot helper for local visual checks. Uses the installed Google Chrome through puppeteer-core.
// Usage: node scripts/shot.mjs <url> <out.png> [--width=1440] [--height=900] [--dark] [--full]
//        [--cookie=name=value] (repeatable, for signed-in pages)
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const args = process.argv.slice(2);
const positional = args.filter((a) => !a.startsWith('--'));
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const has = (name) => args.includes(`--${name}`);

const [url, out] = positional;
if (!url || !out) {
  console.error('Usage: node scripts/shot.mjs <url> <out.png> [--width=1440] [--height=900] [--dark] [--full] [--cookie=name=value]');
  process.exit(1);
}

const width = Number(flag('width', '1440'));
const height = Number(flag('height', '900'));
const cookies = args
  .filter((a) => a.startsWith('--cookie='))
  .map((a) => a.slice('--cookie='.length))
  .map((pair) => {
    const i = pair.indexOf('=');
    return { name: pair.slice(0, i), value: pair.slice(i + 1), url };
  });

const outPath = resolve(out);
mkdirSync(dirname(outPath), { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  userDataDir: resolve('test-artifacts/chrome-profile'),
  args: ['--no-first-run', '--no-default-browser-check'],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 2 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: has('dark') ? 'dark' : 'light' }]);
  if (cookies.length) await browser.setCookie(...cookies);
  await page.evaluateOnNewDocument((theme) => {
    try {
      localStorage.setItem('cp-theme', theme);
    } catch {}
  }, has('dark') ? 'dark' : 'light');
  const res = await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.screenshot({ path: outPath, fullPage: has('full') });
  console.log(`${res ? res.status() : '?'} ${url} -> ${outPath}`);
} finally {
  await browser.close();
}
