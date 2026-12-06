const { chromium } = require('playwright');
const variants = [
  { tag: 'a10_c10', a: 1.0, c: 1.0 },   // 现状
  { tag: 'a05_c10', a: 0.5, c: 1.0 },   // 只提不透明度
  { tag: 'a05_c22', a: 0.5, c: 2.2 },   // 提不透明度 + 颜色转线性
  { tag: 'a04_c18', a: 0.4, c: 1.8 },   // 更激进
];
const mk = (aExp, cExp) => `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  vec3 base = material.diffuse;
  base = pow(clamp(base, 0.0, 1.0), vec3(${cExp.toFixed(2)}));
  material.diffuse = base;
  material.alpha = clamp(pow(material.alpha, ${aExp.toFixed(2)}), 0.0, 1.0);
}`;

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8090/index.html?full=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 120000 });
  await page.waitForTimeout(24000);
  await page.evaluate(() => {
    const a = window.__app;
    a.proj.enable(false); a.proj.setMixImmediate(0);
    if (a.meshModel) a.meshModel.show = false;
    a.flyToLocal([0, -13.5, 3.6], [0, 0, 1.9], 34, 0);
    document.querySelectorAll('.panel').forEach(p => p.style.opacity = '0');
  });
  await page.waitForTimeout(9000);
  for (const v of variants) {
    await page.evaluate((fs) => {
      const a = window.__app, C = a.C;
      const cs = new C.CustomShader({ fragmentShaderText: fs, uniforms: {} });
      a.tileset.customShader = cs;
    }, mk(v.a, v.c));
    await page.waitForTimeout(6000);
    await page.screenshot({ path: `shots/solid_${v.tag}.png`, timeout: 150000 }).catch(e => console.log('shot fail', v.tag, e.message));
    console.log('done', v.tag);
  }
  await browser.close();
})();
