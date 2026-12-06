const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8090/index.html?lite=1&clean=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 60000 });
  await page.waitForTimeout(7000);
  await page.evaluate(() => window.__app.proj.setMixImmediate(0));
  const shots = [
    ['a1', [0, -15, 4.2], 40],
    ['a2', [11, -13, 5.2], 40],
    ['a3', [15, -8, 6.5], 40],
    ['a4', [-13, -12, 5.0], 40],
  ];
  for (const [name, pos, fov] of shots) {
    await page.evaluate(([p, f]) => window.__app.flyToLocal(p, [0, 0, 2.4], f, 0), [pos, fov]);
    await page.waitForTimeout(4000);
    try { await page.screenshot({ path: `shots/${name}.png`, timeout: 60000 }); console.log(name, 'ok'); }
    catch (e) { console.log(name, 'fail', e.message); }
  }
  await browser.close();
})();
