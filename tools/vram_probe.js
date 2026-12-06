const { chromium } = require('playwright');

const INSTRUMENT = () => {
  const a = window.__app;
  const G = a.scene.context._gl;
  const stats = {};
  const add = (k, bytes) => { if (bytes > 0) stats[k] = (stats[k] || 0) + bytes; };

  // sized internalformat（texStorage2D / renderbufferStorage 用的是枚举值）
  const IF = {
    33189: 2, 33190: 3, 33191: 4, 35056: 4, 35057: 4, 36168: 1,
    32854: 2, 32855: 2, 32856: 4, 33321: 1, 33330: 2, 33329: 4,
    33334: 4, 33335: 8, 34836: 16, 34842: 8, 36208: 16, 36214: 8, 36220: 16, 36756: 1,
  };
  const TEXEL = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5124: 4, 5125: 4, 5126: 4, 5131: 2, 33634: 4, 33635: 2, 33637: 8, 36193: 2, 5131: 2, 34042: 8 };
  const CHAN = { 6403: 1, 6407: 3, 6408: 4, 6409: 1, 6410: 2, 36244: 1, 36248: 3, 36249: 4, 36226: 1, 36227: 2, 36232: 1, 36233: 1, 36234: 1, 36235: 2, 36236: 3, 36237: 4, 34041: 4, 6402: 4 };

  const wrap = (name, fn) => {
    const orig = G[name].bind(G);
    G[name] = function (...args) { try { fn(args); } catch (e) {} return orig(...args); };
  };

  wrap('texImage2D', (args) => {
    if (args.length >= 9) {
      const w = args[3], h = args[4], fmt = args[6], type = args[7];
      add('texture', w * h * (CHAN[fmt] || 4) * (TEXEL[type] || 4));
    }
  });
  wrap('texStorage2D', (args) => {
    const levels = args[1], ifmt = args[2], w = args[3], h = args[4];
    add('texture', Math.max(1, levels) * w * h * (IF[ifmt] || 4));
  });
  wrap('renderbufferStorage', (args) => {
    const ifmt = args[1], w = args[2], h = args[3];
    add('renderbuffer', w * h * (IF[ifmt] || 4));
  });
  wrap('renderbufferStorageMultisample', (args) => {
    const samples = args[1], ifmt = args[2], w = args[3], h = args[4];
    add('renderbuffer_msaa', w * h * (IF[ifmt] || 4) * Math.max(1, samples));
  });
  wrap('bufferData', (args) => {
    const d = args[1];
    add('buffer', typeof d === 'number' ? d : (d && d.byteLength) || 0);
  });

  window.__vram = () => {
    const out = {};
    for (const k of Object.keys(stats)) out[k] = +(stats[k] / 1048576).toFixed(1);
    out.__total = +(Object.values(stats).reduce((x, y) => x + y, 0) / 1048576).toFixed(1);
    return out;
  };
  return { msaa: a.scene.msaaSamples, size: [G.drawingBufferWidth, G.drawingBufferHeight] };
};

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8090/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 90000 });
  await page.waitForTimeout(8000);

  const info = await page.evaluate(INSTRUMENT);
  console.log('msaa =', info.msaa, 'drawingBuffer =', info.size.join('x'));
  // 触发一次 resize，重建帧缓冲，好统计它的占用
  await page.evaluate(() => window.__app.viewer.forceResize());
  await page.waitForTimeout(3000);
  console.log('帧缓冲(重建后)', JSON.stringify(await page.evaluate(() => window.__vram())));

  await page.evaluate(() => { window.__vramReset = true; });
  const t0 = await page.evaluate(() => window.__vram());
  await page.click('#qualitySeg .btn[data-q="full"]');
  await page.waitForTimeout(45000);
  const t1 = await page.evaluate(() => window.__vram());
  const delta = {};
  for (const k of Object.keys(t1)) delta[k] = +(t1[k] - (t0[k] || 0)).toFixed(1);
  console.log('切 full 增量(MB)', JSON.stringify(delta));
  await browser.close();
})();
