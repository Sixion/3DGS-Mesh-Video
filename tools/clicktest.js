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
    return { active: a.state.activeId, toast: document.getElementById('toast').textContent, mode: document.getElementById('sbMode').textContent, coord: document.getElementById('sbCoord').textContent };
  });
  console.log('init', JSON.stringify(await read()));
  // 点击模型中部
  await page.mouse.click(700, 380);
  await page.waitForTimeout(3500);
  console.log('click@700,380', JSON.stringify(await read()));
  // 点击平台前缘
  await page.mouse.click(520, 640);
  await page.waitForTimeout(2500);
  console.log('click@520,640', JSON.stringify(await read()));
  // 点击相机图标 CAM-02（右侧杆顶）
  await page.mouse.click(1000, 245);
  await page.waitForTimeout(2500);
  console.log('click@icon', JSON.stringify(await read()));
  await page.screenshot({ path: 'shots/clicktest.png', timeout: 90000 }).catch(()=>{});
  await browser.close();
})();
