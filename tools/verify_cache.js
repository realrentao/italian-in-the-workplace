/* 验证三层缓存：SW 注册/缓存命中、内存热池、点击起播延迟 */
const path = require('path');
const http = require('http');
const fs = require('fs');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg' };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const URL = `http://127.0.0.1:${PORT}/index.html`;
  const browser = await chromium.launch({
    channel: 'msedge',
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  let netAudio = 0;
  let audioResp = [];
  page.on('pageerror', e => errs.push('[pageerror] ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('[console] ' + m.text()); });
  page.on('request', r => { if (r.url().includes('/audio/')) netAudio++; });
  page.on('response', r => { if (r.url().includes('/audio/')) audioResp.push({ f: r.url().split('/').pop(), st: r.status(), sw: r.fromServiceWorker(), range: r.request().headers()['range'] || '' }); });

  await page.goto(URL, { waitUntil: 'load' });
  const sw = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return { ok: false, reason: 'no SW API' };
    const reg = await navigator.serviceWorker.ready;
    return { ok: !!reg.active, scope: reg.scope, state: reg.active && reg.active.state };
  });
  console.log('SW:', JSON.stringify(sw));

  // 进入美甲第一章，等待章级预热
  netAudio = 0;
  await page.evaluate(() => { location.hash = '#/nail/n01'; });
  await page.waitForTimeout(3500);
  const c1 = await page.evaluate(async () => {
    const keys = await caches.keys();
    let n = 0, items = [];
    for (const k of keys) {
      if (k.indexOf('-audio') >= 0) {
        const c = await caches.open(k);
        const ks = await c.keys();
        n += ks.length;
        items = ks.map(r => r.url.split('/').pop());
      }
    }
    return { keys, audioCached: n, hasN01_0: items.includes('n01_0.mp3'), sample: items.slice(0, 8) };
  });
  console.log('预热后:', JSON.stringify(c1), '网络音频请求:', netAudio);
  console.log('SW controller:', await page.evaluate(() => !!navigator.serviceWorker.controller));

  // 测量点击发音延迟（第一次：本章已预热，应命中热池或 SW 缓存）
  const clickLatency = async () => page.evaluate(() => new Promise(resolve => {
    const el = document.querySelector('#viewChapter .txt[data-t="it"]');
    if (!el) return resolve({ err: 'no target' });
    const t0 = performance.now();
    el.click();
    const a = window.IT.audioEl;
    if (!a) return resolve({ err: 'no audioEl' });
    if (!a.paused) return resolve({ ms: Math.round(performance.now() - t0), src: a.src.split('/').pop(), ready: a.readyState });
    const done = () => {
      a.removeEventListener('playing', done);
      resolve({ ms: Math.round(performance.now() - t0), src: a.src.split('/').pop(), ready: a.readyState });
    };
    a.addEventListener('playing', done);
    setTimeout(() => { a.removeEventListener('playing', done); resolve({ ms: -1, src: a.src.split('/').pop(), ready: a.readyState }); }, 3000);
  }));
  netAudio = 0;
  const l1 = await clickLatency();
  console.log('点击起播 #1:', JSON.stringify(l1), '网络音频请求:', netAudio);

  // 刷新页面后再点同一句（纯 SW 缓存命中，应无网络请求）
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(600);
  netAudio = 0; audioResp = [];
  const l2 = await clickLatency();
  await page.waitForTimeout(300);
  console.log('刷新后点击起播 #2:', JSON.stringify(l2), '网络音频请求:', netAudio, 'resp:', JSON.stringify(audioResp));
  console.log('刷新后 SW controller:', await page.evaluate(() => !!navigator.serviceWorker.controller));

  // 连播两句流畅度
  const l3 = await page.evaluate(async () => {
    const items = window.IT.ALL.filter(x => x.prof.id === 'nail' && x.sec.id === 'n01').slice(0, 3);
    window.IT.player.setList(items.map(x => ({ text: x.item.it, audio: x.item.audio, id: x.id, secId: x.sec.id })));
    const t0 = performance.now();
    window.IT.player.start();
    return { ms: Math.round(performance.now() - t0), src: window.IT.audioEl.src.split('/').pop(), playing: !window.IT.audioEl.paused };
  });
  console.log('连播起播:', JSON.stringify(l3));
  console.log('ERRORS:', errs.length, errs.slice(0, 6));
  await browser.close();
  server.close();
})().catch(e => { console.error(e); server.close(); process.exit(1); });
