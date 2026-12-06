const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:8090/index.html?full=1';
const OUT = process.argv[3] || 'shots/depth_full.png';
const TH = Number(process.argv[4] || 0.06);
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 120000 });
  await page.waitForTimeout(Number(process.argv[5] || 26000));
  await page.evaluate((th) => {
    const a = window.__app, C = a.C;
    const add = (local, color) => a.viewer.entities.add({
      position: a.frame.toWorld(local),
      box: { dimensions: new C.Cartesian3(1.4, 1.4, 1.4), material: C.Color.fromCssColorString(color) },
    });
    add([3.4, -3.6, 1.4], '#ff2d55');
    add([-3.4, 3.6, 1.4], '#f5c542');
    const FS = `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  vec3 base = material.diffuse;
  if (material.alpha < ${th.toFixed(2)}) { discard; }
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
  }, TH);
  await page.waitForTimeout(9000);
  try { await page.screenshot({ path: OUT, timeout: 150000 }); console.log('shot ok', OUT); }
  catch (e) { console.log('shot fail', e.message); }
  await browser.close();
})();
