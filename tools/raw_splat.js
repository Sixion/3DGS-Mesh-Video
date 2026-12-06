const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:8090/index.html?full=1';
const OUT = process.argv[3] || 'shots/raw_splat.png';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 120000 });
  await page.waitForTimeout(26000);
  // 关掉投影 + 隐藏 Mesh，只看裸高斯
  await page.evaluate(() => {
    const a = window.__app;
    a.proj.enable(false);
    a.proj.setMixImmediate(0);
    if (a.meshModel) a.meshModel.show = false;
    a.flyToLocal([0, -13.5, 3.6], [0, 0, 1.9], 34, 0);
    document.querySelectorAll('.panel').forEach(p => p.style.opacity = '0');
  });
  await page.waitForTimeout(12000);
  await page.screenshot({ path: OUT, timeout: 150000 });
  console.log('shot ok', OUT);
  await browser.close();
})();
