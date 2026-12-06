const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8090/index.html?full=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 90000 });
  await page.waitForTimeout(20000);
  await page.evaluate(() => window.__app.proj.setMixImmediate(1));
  const shots = [
    ['h1', [6, -8.4, 4.4], [-1, 0.5, 1.6], 46],
    ['h2', [10.5, -11.5, 6.2], [0, 0, 1.9], 42],
    ['h3', [3.2, -11, 3.4], [0, 0, 1.9], 50],
  ];
  for (const [name, pos, tgt, fov] of shots) {
    await page.evaluate(([p, t, f]) => window.__app.flyToLocal(p, t, f, 0), [pos, tgt, fov]);
    await page.waitForTimeout(7000);
    try { await page.screenshot({ path: `shots/${name}.png`, timeout: 90000 }); console.log(name, 'ok'); }
    catch (e) { console.log(name, 'fail', e.message); }
  }
  await browser.close();
})();
