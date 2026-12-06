const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', m => { if (!/GPU stall|GL_INVALID/.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0,200)); });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8090/index.html?full=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 90000 });
  await page.waitForTimeout(25000);
  const steps = [
    { name: 'noproj', js: () => { const a = window.__app; a.proj.enable(false); a.state.projectionOn = false; } },
    { name: 'pov', js: () => { const a = window.__app; a.proj.enable(true); const ch = a.CHANNELS[0]; a.flyToLocal(ch.position, ch.target, ch.fov, 0); } },
    { name: 'side', js: () => { const a = window.__app; a.flyToLocal([16,-16,9],[0,0,2.6],40,0); } },
  ];
  for (const s of steps) {
    await page.evaluate(s.js);
    await page.waitForTimeout(9000);
    try { await page.screenshot({ path: `shots/${s.name}.png`, timeout: 120000 }); console.log(s.name, 'ok'); }
    catch (e) { console.log(s.name, 'failed', e.message); }
  }
  await browser.close();
})();
