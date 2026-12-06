const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const url = process.argv[2] || 'http://localhost:8090/_test.html?lite=1';
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(Number(process.argv[3] || 8000));
  const info = await page.evaluate(() => {
    const v = window.__viewer, t = window.__tileset;
    const s = t && t.statistics;
    return {
      canvas: v && [v.scene.canvas.width, v.scene.canvas.height, v.scene.canvas.clientWidth],
      webgl2: v && v.scene.context.webgl2,
      version: v && v.scene.context._gl.getParameter(v.scene.context._gl.VERSION),
      tiles: s ? { visited: s.visited, selected: s.selected, rendered: s.rendered, total: s.numberOfTilesTotal } : null,
      gs: t && t.gaussianSplatPrimitive ? {
        hasDraw: !!t.gaussianSplatPrimitive._drawCommand,
        numSplats: t.gaussianSplatPrimitive._numSplats,
        splatTexture: !!t.gaussianSplatPrimitive.gaussianSplatTexture,
        sorterState: t.gaussianSplatPrimitive._sorterState,
        ready: t.gaussianSplatPrimitive._ready,
      } : null,
      camera: v && { h: v.camera.heading, p: v.camera.pitch, pos: [v.camera.positionWC.x, v.camera.positionWC.y, v.camera.positionWC.z] },
      error: window.__errors,
    };
  });
  console.log(JSON.stringify(info, null, 2));
  fs.mkdirSync('shots', { recursive: true });
  await page.screenshot({ path: process.argv[4] || 'shots/test2.png' });
  await browser.close();
})();
