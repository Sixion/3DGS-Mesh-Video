const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0,200)); });
  await page.goto('http://localhost:8090/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 60000 });
  await page.waitForTimeout(6000);

  const report = async (tag) => {
    const s = await page.evaluate(() => {
      const a = window.__app;
      return {
        active: a.state.activeId,
        mix: +a.proj.u.mix.value.toFixed(2),
        video: (document.querySelector('#videoLayer video.active') || {}).src,
        toast: (document.getElementById('toast') || {}).textContent,
        mode: (document.getElementById('sbMode') || {}).textContent,
        kChannel: (document.getElementById('kChannel') || {}).textContent,
        marks: a.state.marks.length,
      };
    });
    console.log(tag, JSON.stringify(s));
  };

  await report('init');
  // 1) 切换通道
  await page.click('.channel:nth-child(2)');
  await page.waitForTimeout(7000);
  await report('afterSelect2');

  // 2) 视频画面点击
  const box = await page.locator('.video-frame').boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.55);
  await page.waitForTimeout(6000);
  await report('afterVideoClick');

  // 3) 场景点击（点击模型区域）
  await page.mouse.click(760, 380);
  await page.waitForTimeout(4000);
  await report('afterSceneClick');

  await page.screenshot({ path: 'shots/interact.png', timeout: 90000 }).catch(e => console.log('shot fail', e.message));
  await browser.close();
})();
