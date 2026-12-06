const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8090/index.html?lite=1&clean=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 60000 });
  await page.waitForTimeout(7000);
  await page.evaluate(() => { window.__app.proj.setMixImmediate(0); window.__app.flyToLocal([17,-19,10],[0,0,2.6],42,0); });
  const rots = [['r0', 0], ['rx90', Math.PI/2], ['rxm90', -Math.PI/2]];
  for (const [name, a] of rots) {
    await page.evaluate((ang) => {
      const a = window.__app; const C = a.C;
      const rot = C.Matrix4.fromRotationTranslation(C.Matrix3.fromRotationX(ang), C.Cartesian3.ZERO, new C.Matrix4());
      const base = C.Matrix4.fromTranslation(new C.Cartesian3(0,0,0.35), new C.Matrix4());
      a.tileset.modelMatrix = C.Matrix4.multiply(a.frame.enu, C.Matrix4.multiply(base, rot, new C.Matrix4()), new C.Matrix4());
    }, a);
    await page.waitForTimeout(4000);
    try { await page.screenshot({ path: `shots/${name}.png`, timeout: 60000 }); console.log(name, 'ok'); }
    catch (e) { console.log(name, 'fail', e.message); }
  }
  await browser.close();
})();
