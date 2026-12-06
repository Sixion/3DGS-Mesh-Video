const { chromium } = require('playwright');

function fs(gamma, alphaExp) {
  return `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  vec3 base = material.diffuse;
  float lum = dot(base, vec3(0.2126, 0.7152, 0.0722));
  float sat = max(max(base.r, base.g), base.b) - min(min(base.r, base.g), base.b);
  float haze = smoothstep(0.70, 0.95, lum) * (1.0 - smoothstep(0.10, 0.22, sat));
  base = mix(base, vec3(0.30, 0.33, 0.38), haze * 0.6);
  vec3 baseLin = pow(clamp(base, 0.0, 1.0), vec3(${gamma}));
  material.diffuse = baseLin;
  float a = pow(clamp(material.alpha, 0.0, 1.0), ${alphaExp});
  material.alpha = a * (1.0 - 0.85 * haze);
}`;
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8090/index.html?full=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 120000 });
  await page.waitForTimeout(24000);
  const info = await page.evaluate(() => {
    const a = window.__app;
    a.proj.enable(false); a.proj.setMixImmediate(0);
    if (a.meshModel) a.meshModel.show = false;
    a.flyToLocal([0, -13.5, 3.6], [0, 0, 1.9], 34, 0);
    document.querySelectorAll('.panel').forEach(p => p.style.opacity = '0');
    return { hdr: a.scene.highDynamicRange, tone: a.scene.frameState && a.scene.frameState.useHdr };
  });
  console.log('scene', JSON.stringify(info));
  await page.waitForTimeout(9000);
  for (const g of [1.0, 1.4, 2.2]) {
    await page.evaluate((text) => {
      const a = window.__app, C = a.C;
      a.tileset.customShader = new C.CustomShader({ fragmentShaderText: text, uniforms: {} });
    }, fs(g, 0.5));
    await page.waitForTimeout(6000);
    await page.screenshot({ path: `shots/gamma_${String(g).replace('.', '')}.png`, timeout: 150000 }).catch(e => console.log('fail', g, e.message));
    console.log('done', g);
  }
  await browser.close();
})();
