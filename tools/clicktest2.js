const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8080/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 60000 });
  await page.waitForTimeout(5000);
  const read = () => page.evaluate(() => {
    const a = window.__app;
    return { active: a.state.activeId, toast: document.getElementById('toast').textContent, mode: document.getElementById('sbMode').textContent, marks: a.state.marks.length };
  });
  // 计算相机图标屏幕坐标
  const iconPos = await page.evaluate(() => {
    const a = window.__app, C = a.C;
    const ch = a.CHANNELS[1];
    const w = a.frame.toWorld(ch.position);
    const p = C.SceneTransforms.worldToWindowCoordinates(a.scene, w);
    return p ? { x: p.x, y: p.y } : null;
  });
  console.log('icon', JSON.stringify(iconPos));
  // 模型中心的屏幕坐标
  const modelPos = await page.evaluate(() => {
    const a = window.__app, C = a.C;
    const w = a.frame.toWorld([0.5, 0.5, 1.6]);
    const p = C.SceneTransforms.worldToWindowCoordinates(a.scene, w);
    return p ? { x: p.x, y: p.y } : null;
  });
  console.log('model', JSON.stringify(modelPos));
  console.log('init', JSON.stringify(await read()));
  if (modelPos) { await page.mouse.click(modelPos.x, modelPos.y); await page.waitForTimeout(3000); console.log('clickModel', JSON.stringify(await read())); }
  if (iconPos) { await page.mouse.click(iconPos.x, iconPos.y); await page.waitForTimeout(3000); console.log('clickIcon', JSON.stringify(await read())); }
  await page.screenshot({ path: 'shots/clicktest2.png', timeout: 90000 }).catch(()=>{});
  await browser.close();
})();
