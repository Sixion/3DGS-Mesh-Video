const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { const t = m.text(); if (!t.includes('GPU stall')) console.log('[console]', t); });
  page.on('requestfailed', r => console.log('[reqfail]', r.url(), r.failure() && r.failure().errorText));
  page.on('response', r => { if (r.url().includes('splat')) console.log('[resp]', r.status(), r.url()); });
  await page.goto('http://localhost:8080/_test2.html', { waitUntil: 'load' });
  await page.waitForTimeout(7000);
  console.log(JSON.stringify(await page.evaluate(() => {
    const t = window.__ts; const r = t.root;
    return {
      stats: t._statistics && { visited: t._statistics.visited, selected: t._statistics.selected, uf: t._statistics.numberOfPendingRequests },
      rootState: r._contentState, contentAvailable: r.contentAvailable, hasContent: !!r.content,
      contentResource: r._contentResource && r._contentResource.url,
      tilesetUrl: t.url, basePath: t._basePath,
      bv: r._boundingVolume && r._boundingVolume.constructor.name,
      tileTransform: r._transform,
      ext: Object.keys(t.extensions || {}),
      gsPrim: !!t.gaussianSplatPrimitive,
    };
  }), null, 2));
  await browser.close();
})();
