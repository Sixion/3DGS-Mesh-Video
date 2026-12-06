const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', m => { if (!/GPU stall|GL_INVALID/.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 300)); });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(process.argv[2], { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 60000 });
  await page.waitForTimeout(Number(process.argv[3] || 6000));
  if (process.argv[5]) await page.evaluate(process.argv[5]);
  await page.waitForTimeout(Number(process.argv[4] || 8000));
  try { await page.screenshot({ path: process.argv[6] || 'shots/state.png', timeout: 120000 }); console.log('shot ok'); }
  catch (e) { console.log('shot failed', e.message); }
  await browser.close();
})();
