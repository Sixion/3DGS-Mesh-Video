const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[err]', m.text().slice(0, 200)); });
  await page.goto('http://localhost:8090/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 60000 });
  await page.waitForTimeout(8000);

  const read = (tag) => page.evaluate((t) => {
    const a = window.__app;
    return {
      tag: t,
      depthMode: a.proj.depthMode,
      translucency: a.proj.splatShader.translucencyMode,
      boundShaderIsCurrent: a.tileset.customShader === a.proj.splatShader,
      mix: +a.proj.u.mix.value.toFixed(2),
      toast: document.getElementById('toast').textContent.slice(0, 40),
    };
  }, tag).then(r => console.log(JSON.stringify(r)));

  await read('init');
  await page.evaluate(() => document.getElementById('swDepth').click());
  await page.waitForTimeout(4000);
  await read('afterOn');
  await page.screenshot({ path: 'shots/toggle_on.png', timeout: 120000 });
  await page.evaluate(() => document.getElementById('swDepth').click());
  await page.waitForTimeout(4000);
  await read('afterOff');
  await page.screenshot({ path: 'shots/toggle_off.png', timeout: 120000 });
  await browser.close();
})();
