const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8090/index.html?lite=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.tileset, null, { timeout: 60000 });
  await page.waitForTimeout(6000);
  const dump = await page.evaluate(() => {
    const t = window.__app.tileset;
    const out = { tilesetKeys: Object.keys(t).filter(k => /root|content|primitive|model|_/i.test(k)).slice(0, 60) };
    const root = t._root;
    out.rootKeys = root ? Object.keys(root).slice(0, 60) : null;
    const content = root && root.content;
    out.contentType = content ? content.constructor.name : null;
    out.contentKeys = content ? Object.keys(content).slice(0, 60) : null;
    // 深挖一层：找 drawCommands
    const seen = [];
    const walk = (o, path, depth) => {
      if (!o || depth > 2 || seen.length > 40) return;
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (k === 'renderState' || /drawCommand|_drawCommands/i.test(k)) seen.push(path + '.' + k + ' :: ' + (v && v.constructor ? v.constructor.name : typeof v));
      }
    };
    if (content) for (const k of Object.keys(content)) walk(content[k], 'content.' + k, 0);
    out.drawHints = seen;
    return out;
  });
  console.log(JSON.stringify(dump, null, 1).slice(0, 4000));
  await browser.close();
})();
