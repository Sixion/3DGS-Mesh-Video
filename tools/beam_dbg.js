const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  page.on('pageerror', e => console.log('[pageerror]', e.stack));
  await page.goto('http://localhost:8090/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  const r = await page.evaluate(() => {
    const C = window.__app.C;
    const pos = new Float64Array([0,0,0, 10,0,0, 0,10,0]);
    try {
      const g = new C.Geometry({
        attributes: { position: new C.GeometryAttribute({ componentDatatype: C.ComponentDatatype.DOUBLE, componentsPerAttribute: 3, values: pos }) },
        primitiveType: C.PrimitiveType.TRIANGLES,
        boundingSphere: C.BoundingSphere.fromVertices(pos),
      });
      const p = new C.Primitive({
        geometryInstances: new C.GeometryInstance({ geometry: g, attributes: { color: C.Color.RED.withAlpha(0.2) } }),
        appearance: new C.PerInstanceColorAppearance({ translucent: true, closed: false }),
        asynchronous: false,
      });
      return 'ok ' + JSON.stringify(C.BoundingSphere.fromVertices(pos).radius);
    } catch (e) { return 'err ' + e.message + '\n' + e.stack; }
  });
  console.log(r);
  await browser.close();
})();
