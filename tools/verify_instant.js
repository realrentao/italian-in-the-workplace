/* 秒开专项验证：
   1) 首屏内联骨架：故意把 data.js 延迟 3s，测职业卡/样式可见时间（应 < 300ms）；
   2) SW v3 Cache-First：本地 http 起服务，二次访问应 0 网络请求即秒显；
   3) 点击起播延迟 + 移动端零溢出。 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.mp3': 'audio/mpeg' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
      const ext = path.extname(file);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

(async () => {
  const srv = await serve();
  const port = srv.address().port;
  const BASE = 'http://127.0.0.1:' + port + '/';
  const browser = await chromium.launch({ channel: 'msedge', executablePath: EDGE, headless: true });
  const errs = [];

  // ---- 1) 首屏骨架：延迟 data.js 3s ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push('[skeleton] ' + e.message));
    await p.route('**/data/data.js', async (route) => {
      await new Promise(r => setTimeout(r, 3000));
      await route.continue();
    });
    const t0 = Date.now();
    await p.goto(BASE, { waitUntil: 'commit' });
    // 轮询职业卡出现且带样式的时刻（data.js 仍被延迟 3s，window.IT 尚未就绪）
    const sk = await p.waitForFunction(() => {
      const c = document.querySelector('#profGrid .pcard');
      if (!c) return null;
      const bg = getComputedStyle(c).backgroundColor;
      if (bg === 'rgba(0, 0, 0, 0)') return null;
      return { cards: document.querySelectorAll('#profGrid .pcard').length,
               nav: document.querySelectorAll('#profNav .pnav').length,
               bg, itReady: !!window.IT };
    }, null, { timeout: 8000 }).then(h => h.jsonValue());
    console.log('SKELETON (data.js 延迟3s):', Date.now() - t0 + 'ms', JSON.stringify(sk));
    // 骨架点击降级：点快递外卖卡应立即写 hash
    await p.click('#profGrid .pcard[data-p="consegna"]');
    await p.waitForTimeout(100);
    console.log('SKELETON CLICK HASH:', await p.evaluate(() => location.hash));
    await ctx.close();
  }

  // ---- 2) SW v3 Cache-First 二次访问 ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push('[sw] ' + e.message));
    await p.goto(BASE, { waitUntil: 'load' });
    await p.evaluate(async () => { await navigator.serviceWorker.ready; });
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(400);
    let net = 0;
    const onReq = (r) => { if (!r.url().includes('/sw.js')) net++; };
    p.on('request', onReq);
    const t0 = Date.now();
    await p.reload({ waitUntil: 'load' });
    const ms = Date.now() - t0;
    p.off('request', onReq);
    const sw = await p.evaluate(async () => ({
      ctrl: !!navigator.serviceWorker.controller,
      keys: await caches.keys(),
      shell: (await (await caches.open('itprof-v3-shell')).keys()).length,
      cards: document.querySelectorAll('#profGrid .pcard').length,
      itReady: !!window.IT
    }));
    console.log('SW CACHE-FIRST 二次访问:', ms + 'ms', '真实网络请求=' + net, JSON.stringify(sw));
    // 点击发音
    await p.evaluate(() => { location.hash = '#/consegna/d17'; });
    await p.waitForTimeout(2500);
    const lat = await p.evaluate(() => new Promise(res => {
      const el = document.querySelector('#viewChapter .it.txt');
      if (!el) return res({ err: 'no el' });
      const t0 = performance.now(); el.click();
      const a = window.IT.audioEl;
      const f = () => { a.removeEventListener('playing', f); res({ ms: Math.round(performance.now() - t0), src: a.src.split('/').pop() }); };
      a.addEventListener('playing', f); if (!a.paused) f();
      setTimeout(() => { a.removeEventListener('playing', f); res({ ms: -1, src: a.src.split('/').pop() }); }, 4000);
    }));
    console.log('CLICK LATENCY:', JSON.stringify(lat));
    await ctx.close();
  }

  // ---- 3) 移动端零溢出 ----
  for (const vw of [390, 360, 320]) {
    const mp = await browser.newPage({ viewport: { width: vw, height: 844 } });
    await mp.goto(BASE, { waitUntil: 'load' });
    await mp.waitForTimeout(300);
    const bad = await mp.evaluate((vw) => {
      const out = [];
      document.querySelectorAll('body *').forEach(el => {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        if (el.closest('#sidebar') && !document.querySelector('#sidebar').classList.contains('open')) return;
        const b = el.getBoundingClientRect();
        if (!b.width || !b.height) return;
        if (b.right > vw + 1 || b.left < -1) out.push(el.className || el.tagName);
      });
      return out.slice(0, 4);
    }, vw);
    console.log('MOBILE', vw, bad.length ? JSON.stringify(bad) : 'OK 零溢出');
    await mp.close();
  }

  console.log('ERRORS:', errs.length, errs.slice(0, 5));
  await browser.close();
  srv.close();
})().catch(e => { console.error(e); process.exit(1); });
