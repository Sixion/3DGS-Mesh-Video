const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8090/index.html?lite=1&clean=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 60000 });
  await page.waitForTimeout(8000);
  await page.evaluate(() => window.__app.proj.setMixImmediate(0));
  const angles = [
    ['south', [0, -19, 5.5]],
    ['east', [19, 0, 5.5]],
    ['north', [0, 19, 5.5]],
    ['west', [-19, 0, 5.5]],
  ];
  for (const [name, pos] of angles) {
    await page.evaluate((p) => window.__app.flyToLocal(p, [0, 0, 2.6], 42, 0), pos);
    await page.waitForTimeout(3500);
    try { await page.screenshot({ path: `shots/angle_${name}.png`, timeout: 60000 }); console.log(name, 'ok'); }
    catch (e) { console.log(name, 'fail', e.message); }
  }
  await browser.close();
})();
