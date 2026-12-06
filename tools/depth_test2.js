const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[err]', m.text().slice(0, 200)); });
  await page.goto('http://localhost:8090/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 60000 });
  await page.waitForTimeout(7000);

  const ok = await page.evaluate(() => {
    const a = window.__app, C = a.C;
    const add = (local, color) => a.viewer.entities.add({
      position: a.frame.toWorld(local),
      box: { dimensions: new C.Cartesian3(1.4, 1.4, 1.4), material: C.Color.fromCssColorString(color) },
    });
    add([3.4, -3.6, 1.4], '#ff2d55');
    add([0, 0, 1.3], '#22d3a6');
    add([-3.4, 3.6, 1.4], '#f5c542');

    // 不透明模式 + 颜色反预乘 + 丢弃近似透明片元
    const FS = `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  vec3 base = material.diffuse;
  float a = material.alpha;
  if (a < 0.10) { discard; }
  float lum = dot(base, vec3(0.2126, 0.7152, 0.0722));
  float sat = max(max(base.r, base.g), base.b) - min(min(base.r, base.g), base.b);
  float haze = smoothstep(0.70, 0.95, lum) * (1.0 - smoothstep(0.10, 0.22, sat));
  base = mix(base, vec3(0.055, 0.075, 0.10), haze * 0.78);
  material.diffuse = base;
  material.alpha = 1.0;
}`;
    const cs = new C.CustomShader({
      translucencyMode: C.CustomShaderTranslucencyMode.OPAQUE,
      fragmentShaderText: FS,
      uniforms: {},
    });
    a.proj.splatShader = cs;
    a.tileset.customShader = cs;
    return { tm: cs.translucencyMode };
  });
  console.log('opaque+compensate', JSON.stringify(ok));
  await page.waitForTimeout(10000);
  try { await page.screenshot({ path: 'shots/depth_comp2.png', timeout: 120000 }); console.log('shot comp ok'); }
  catch (e) { console.log('shot fail', e.message); }
  await browser.close();
})();
