const { chromium } = require('playwright');

const HOOK = () => {
  const stats = (window.__glstats = { texture: 0, renderbuffer: 0, buffer: 0, msaaSamples: 0, resizeCount: 0, log: [] });
  const IF = {
    33189: 2, 33190: 3, 33191: 4, 35056: 4, 35057: 4, 36168: 1,
    32854: 2, 32855: 2, 32856: 4, 33321: 1, 33329: 4, 33330: 2,
    33334: 4, 33335: 8, 34836: 16, 34842: 8, 36208: 16, 36214: 8, 36220: 16, 36756: 1,
  };
  const TEXEL = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5124: 4, 5125: 4, 5126: 4, 33635: 2, 33637: 8, 34042: 8, 36193: 2 };
  const CHAN = { 6403: 1, 6407: 3, 6408: 4, 6409: 1, 6410: 2, 34041: 4, 6402: 4, 36244: 1, 36248: 3, 36249: 4, 36226: 1, 36227: 2, 36232: 1, 36233: 1, 36234: 1, 36235: 2, 36236: 3, 36237: 4 };

  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, opts) {
    const ctx = orig.call(this, type, opts);
    if (!ctx || !/webgl/.test(type)) return ctx;
    const press = {
      texImage2D(a) { if (a.length >= 9) { const b = (a[3] | 0) * (a[4] | 0) * (CHAN[a[6]] || 4) * (TEXEL[a[7]] || 4); stats.texture += b; if (b > 1048576) stats.log.push(['tex2d', a[3], a[4], Math.round(b / 1048576)]); } },
      texStorage2D(a) { const b = Math.max(1, a[1] | 0) * (a[3] | 0) * (a[4] | 0) * (IF[a[2]] || 4); stats.texture += b; if (b > 1048576) stats.log.push(['texStorage2d', a[3], a[4], Math.round(b / 1048576)]); },
      renderbufferStorage(a) { stats.renderbuffer += (a[2] | 0) * (a[3] | 0) * (IF[a[1]] || 4); },
      renderbufferStorageMultisample(a) {
        const bytes = (a[3] | 0) * (a[4] | 0) * (IF[a[2]] || 4) * Math.max(1, a[1] | 0);
        stats.renderbuffer += bytes;
        stats.msaaSamples = Math.max(stats.msaaSamples, a[1] | 0);
      },
      bufferData(a) { const d = a[1]; stats.buffer += (typeof d === 'number' ? d : (d && d.byteLength) || 0); },
    };
    return new Proxy(ctx, {
      get(target, prop) {
        const v = target[prop];
        if (typeof v === 'function') {
          if (press[prop]) return function (...args) { try { press[prop](args); } catch (e) {} return v.apply(target, args); };
          return v.bind(target);
        }
        return v;
      },
    });
  };
};

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.addInitScript(HOOK);
  await page.goto('http://localhost:8090/index.html?full=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 120000 });
  await page.waitForTimeout(40000);
  const r = await page.evaluate(() => {
    const s = window.__glstats;
    const mb = (x) => +(x / 1048576).toFixed(1);
    return {
      size: [window.__app.scene.context._gl.drawingBufferWidth, window.__app.scene.context._gl.drawingBufferHeight].join('x'),
      dpr: window.devicePixelRatio,
      msaa: window.__app.scene.msaaSamples,
      textureMB: mb(s.texture),
      renderbufferMB: mb(s.renderbuffer),
      bufferMB: mb(s.buffer),
      totalMB: mb(s.texture + s.renderbuffer + s.buffer),
      maxMsaa: s.msaaSamples,
      top: s.log.sort((x, y) => y[3] - x[3]).slice(0, 12),
    };
  });
  console.log(JSON.stringify(r, null, 1));
  await browser.close();
})();
