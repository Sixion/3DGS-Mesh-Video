const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  page.on('pageerror', e => console.log('[pageerror]', e.stack, '\n---'));
  await page.goto('http://localhost:8080/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForTimeout(12000);
  await browser.close();
})();
