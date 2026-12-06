const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[err]', m.text().slice(0, 200)); });
  await page.goto('http://localhost:8090/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 60000 });
  await page.waitForTimeout(7000);

  // 放三个不透明方块：近侧（相机与模型之间）、模型内部、远侧
  const info = await page.evaluate(() => {
    const a = window.__app, C = a.C;
    const add = (name, local, color) => {
      a.viewer.entities.add({
        name,
        position: a.frame.toWorld(local),
        box: { dimensions: new C.Cartesian3(1.4, 1.4, 1.4), material: C.Color.fromCssColorString(color) },
      });
    };
    add('near', [3.4, -3.6, 1.4], '#ff2d55');
    add('inside', [0, 0, 1.3], '#22d3a6');
    add('far', [-3.4, 3.6, 1.4], '#f5c542');
    return { tm: C.CustomShaderTranslucencyMode, has: !!a.proj.splatShader.translucencyMode };
  });
  console.log('enum', JSON.stringify(info.tm), 'shaderHasProp', info.has);
  await page.waitForTimeout(4000);
  await page.screenshot({ path: 'shots/depth_default.png', timeout: 120000 });
  console.log('shot default ok');

  // 切换高斯为不透明模式（写深度）
  const r = await page.evaluate(() => {
    const a = window.__app, C = a.C;
    const old = a.proj.splatShader;
    const cs = new C.CustomShader({
      uniforms: {
        u_video: a.proj.u.video, u_camProj: a.proj.u.camProj, u_camBasis: a.proj.u.camBasis,
        u_eyeOffset: a.proj.u.eyeOffset, u_videoMix: a.proj.u.mix, u_videoGain: a.proj.u.gain,
      },
      translucencyMode: C.CustomShaderTranslucencyMode.OPAQUE,
      fragmentShaderText: old.fragmentShaderText,
    });
    const tm = cs._textureManager;
    if (tm) tm.getTexture = () => a.proj.activeTexture || a.scene.context.defaultTexture;
    a.proj.splatShader = cs;
    a.tileset.customShader = cs;
    return { set: cs.translucencyMode };
  });
  console.log('opaque mode', JSON.stringify(r));
  await page.waitForTimeout(9000);
  try { await page.screenshot({ path: 'shots/depth_opaque.png', timeout: 120000 }); console.log('shot opaque ok'); }
  catch (e) { console.log('shot fail', e.message); }
  await browser.close();
})();
