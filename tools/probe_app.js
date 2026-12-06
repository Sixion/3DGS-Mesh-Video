const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const logs = [];
  page.on('console', m => { if (!/GPU stall/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', e => logs.push('[pageerror] ' + e.message));
  page.on('requestfailed', r => logs.push('[reqfail] ' + r.url()));
  await page.goto(process.argv[2] || 'http://localhost:8080/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForTimeout(Number(process.argv[3] || 20000));
  const info = await page.evaluate(() => ({
    loadingText: (document.getElementById('loadingSub')||{}).textContent,
    hasLoading: !!document.getElementById('loading'),
    fps: (document.getElementById('statFps')||{}).textContent,
    assets: (document.getElementById('statAssets')||{}).textContent,
    channels: document.querySelectorAll('.channel').length,
    videoActive: (document.querySelector('#videoLayer video.active')||{}).src,
    projTag: (document.getElementById('projTag')||{}).className,
  }));
  console.log(JSON.stringify(info, null, 2));
  console.log(logs.slice(-40).join('\n'));
  try { await page.screenshot({ path: process.argv[4] || 'shots/app1.png', timeout: 90000 }); console.log('shot ok'); }
  catch (e) { console.log('shot failed', e.message); }
  await browser.close();
})();
