const { chromium } = require('playwright');
const PREFIX = process.argv[2] || 'sh';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[err]', m.text().slice(0, 300)); });
  await page.goto(process.argv[3] || 'http://localhost:8090/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 150000 });
  await page.waitForTimeout(30000);
  const info = await page.evaluate(() => {
    const t = window.__app.tileset;
    const c = t._root && t._root.content;
    const ks = c ? Object.keys(c).filter(k => /spherical|packed/i.test(k)) : [];
    const out = { keys: ks };
    if (c) {
      out.degree = c._sphericalHarmonicsDegree;
      out.coefCount = c._sphericalHarmonicsCoefficientCount;
      out.packedLen = c._packedSphericalHarmonicsData ? c._packedSphericalHarmonicsData.length : null;
      out.points = c._positions ? c._positions.length / 3 : null;
    }
    out.cameraHeading = window.__app.viewer.camera.heading;
    return out;
  });
  console.log(JSON.stringify(info));
  // 转 90° 看视角相关效果
  await page.evaluate(() => {
    const a = window.__app;
    a.flyToLocal([0, -13.5, 3.6], [0, 0, 1.9], 34, 0);
    document.querySelectorAll('.panel').forEach(p => p.style.opacity = '0');
    a.proj.enable(false); a.proj.setMixImmediate(0);
  });
  await page.waitForTimeout(8000);
  await page.screenshot({ path: `shots/${PREFIX}_side.png`, timeout: 150000 });
  await page.evaluate(() => { window.__app.flyToLocal([0, -13.5, 3.6], [0, 0, 1.9], 34, 0); });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `shots/${PREFIX}_front.png`, timeout: 150000 });
  console.log('shots ok');
  await browser.close();
})();
