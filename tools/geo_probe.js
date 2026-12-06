const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(process.argv[2] || 'http://localhost:8090/index.html?full=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset && window.__app.tileset._root && window.__app.tileset._root.content, null, { timeout: 120000 });
  await page.waitForTimeout(30000);
  const r = await page.evaluate(() => {
    const t = window.__app.tileset, c = t._root.content;
    const stats = (arr, stride) => {
      if (!arr) return null;
      const n = arr.length / stride;
      const mins = [Infinity, Infinity, Infinity], maxs = [-Infinity, -Infinity, -Infinity];
      let s = 0;
      const step = Math.max(1, Math.floor(n / 5000));
      let cnt = 0;
      for (let i = 0; i < n; i += step) {
        for (let k = 0; k < stride && k < 3; k++) {
          const v = arr[i * stride + k];
          if (v < mins[k]) mins[k] = v;
          if (v > maxs[k]) maxs[k] = v;
        }
        s += arr[i * stride];
        cnt++;
      }
      return { n, min: mins.map(v => +v.toFixed(2)), max: maxs.map(v => +v.toFixed(2)), mean0: +(s / cnt).toFixed(3) };
    };
    return {
      points: c._positions ? c._positions.length / 3 : null,
      pos: stats(c._positions, 3),
      scale: stats(c._scales, 3),
      rot: stats(c._rotations, 4),
      shDegree: c._sphericalHarmonicsDegree,
      modelMatrixScale: window.__app.C.Matrix4.getScale(t.modelMatrix, new window.__app.C.Cartesian3()),
    };
  });
  console.log(JSON.stringify(r, null, 1));
  await browser.close();
})();
