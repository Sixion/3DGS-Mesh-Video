const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const url = process.argv[2] || 'http://localhost:8090/_test.html?lite=1';
  const out = process.argv[3] || 'shots/test.png';
  const wait = Number(process.argv[4] || 9000);
  const browser = await chromium.launch({
    args: [
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist', '--enable-webgl', '--disable-web-security',
      '--no-sandbox',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', e => logs.push('[pageerror] ' + e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(wait);
  fs.mkdirSync(require('path').dirname(out), { recursive: true });
  await page.screenshot({ path: out });
  const hud = await page.$eval('#hud', el => el.textContent).catch(() => '');
  const errs = await page.evaluate(() => window.__errors || []).catch(() => []);
  console.log('--- HUD ---\n' + hud);
  console.log('--- console (last 30) ---\n' + logs.slice(-30).join('\n'));
  console.log('--- errors ---\n' + errs.join('\n'));
  await browser.close();
})();
