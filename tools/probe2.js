const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(process.argv[2] || 'http://localhost:8080/_test.html?lite=1', { waitUntil: 'load' });
  await page.waitForTimeout(8000);
  console.log(JSON.stringify(await page.evaluate(() => {
    const v = window.__viewer, t = window.__tileset;
    const bs = t.boundingSphere; const rbs = t.root && t.root.boundingSphere;
    return {
      tilesetBS: bs && { c: [bs.center.x, bs.center.y, bs.center.z], r: bs.radius },
      rootBS: rbs && { c: [rbs.center.x, rbs.center.y, rbs.center.z], r: rbs.radius },
      rootHasContent: !!(t.root && t.root.content),
      rootState: t.root && t.root._contentState,
      camDist: Cesium.Cartesian3.distance(v.camera.positionWC, bs.center),
      modelMatrix: t.modelMatrix,
      tilesetReady: t.readyPromise ? 'promise' : 'n/a',
      primCount: v.scene.primitives.length,
      tilesVisible: t.root && t.root._visiblePromise,
      refines: t.root && t.root.refine,
    };
  }), null, 2));
  await browser.close();
})();
