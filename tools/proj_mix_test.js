const { chromium } = require('playwright');

function fs(mix, alphaBoost, contrast) {
  const f = (v) => Number(v).toFixed(2);
  const m = f(mix), ab = f(alphaBoost), ct = f(contrast);
  return `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  vec3 base = material.diffuse;
  float lum = dot(base, vec3(0.2126, 0.7152, 0.0722));
  float sat = max(max(base.r, base.g), base.b) - min(min(base.r, base.g), base.b);
  float haze = smoothstep(0.70, 0.95, lum) * (1.0 - smoothstep(0.10, 0.22, sat));
  base = mix(base, vec3(0.30, 0.33, 0.38), haze * 0.6);
  float mask = 0.0;
  vec3 col = vec3(0.0);
  if (u_videoMix > 0.001) {
    vec4 clip = u_camProj * vec4(u_camBasis * (fsInput.attributes.positionEC - u_eyeOffset), 1.0);
    if (clip.w > 0.0) {
      vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
      if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
        vec2 e = abs(uv - 0.5) * 2.0;
        float feather = 1.0 - smoothstep(0.86, 1.0, max(e.x, e.y));
        float nearFade = smoothstep(0.6, 3.0, clip.w);
        mask = u_videoMix * feather * nearFade;
        vec2 uv2 = (uv - 0.5) * 0.72 + 0.5;
        col = texture(u_video, uv2).rgb;
        col = clamp((col - 0.5) * ${ct} + 0.5, 0.0, 1.0);
      }
    }
  }
  material.diffuse = mix(base, col, mask * ${m});
  float a = pow(clamp(material.alpha, 0.0, 1.0), 0.5);
  material.alpha = clamp(a * (1.0 - 0.85 * haze) * (1.0 + ${ab} * mask), 0.0, 1.0);
}`;
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8090/index.html?full=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 120000 });
  await page.waitForTimeout(28000);
  await page.evaluate(() => { window.__app.proj.setMixImmediate(1); });
  await page.waitForTimeout(3000);
  const variants = [
    ['m30', 0.30, 0.0, 1.0],
    ['m60', 0.60, 0.45, 1.0],
    ['m80', 0.80, 0.55, 1.10],
  ];
  for (const [tag, mix, ab, ct] of variants) {
    await page.evaluate(({ text }) => {
      const a = window.__app, C = a.C;
      const cs = new C.CustomShader({
        uniforms: {
          u_video: a.proj.u.video, u_camProj: a.proj.u.camProj, u_camBasis: a.proj.u.camBasis,
          u_eyeOffset: a.proj.u.eyeOffset, u_videoMix: a.proj.u.mix, u_videoGain: a.proj.u.gain,
        },
        fragmentShaderText: text,
      });
      const tm = cs._textureManager;
      if (tm) tm.getTexture = () => a.proj.activeTexture || a.scene.context.defaultTexture;
      a.tileset.customShader = cs;
    }, { text: fs(mix, ab, ct) });
    await page.waitForTimeout(6000);
    await page.screenshot({ path: `shots/proj_${tag}.png`, timeout: 150000 }).catch(e => console.log('fail', tag, e.message));
    console.log('done', tag);
  }
  await browser.close();
})();
