const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8080/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 60000 });
  await page.waitForTimeout(6000);
  console.log(JSON.stringify(await page.evaluate(() => {
    const a = window.__app;
    a.proj.enable(false);
    return new Promise(res => setTimeout(() => res({
      mix: a.proj.mixValue,
      umix: a.proj.u.mix.value,
      target: a.proj.targetMix,
      projOn: a.state.projectionOn,
      splatShaderMix: a.proj.splatShader.uniforms.u_videoMix === a.proj.u.mix,
      meshShaderMix: a.proj.meshShader.uniforms.u_videoMix === a.proj.u.mix,
      bloom: a.scene.postProcessStages.bloom.enabled,
      hdr: a.scene.highDynamicRange,
      fxaa: a.scene.postProcessStages.fxaa.enabled,
      splatCount: a.tileset && a.tileset.gaussianSplatPrimitive && a.tileset.gaussianSplatPrimitive._numSplats,
      tilesLoaded: a.tileset && a.tileset.tilesLoaded,
    }), 4000));
  }), null, 2));
  await browser.close();
})();
