/* 快递外卖板块专项验证：22 章导航、对话中文、点读发音、移动端零溢出 */
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  page.on('pageerror', e => errs.push('[pageerror] ' + e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(400);

  const home = await page.evaluate(() => {
    const card = document.querySelector('#profGrid .pcard[data-p="consegna"]');
    return { card: !!card, text: card && card.textContent.replace(/\s+/g, ' ').trim().slice(0, 90),
             totalCards: document.querySelectorAll('#profGrid .pcard').length };
  });
  console.log('HOME:', JSON.stringify(home));

  await page.evaluate(() => { location.hash = '#/consegna'; });
  await page.waitForTimeout(400);
  const toc = await page.evaluate(() => ({
    title: document.querySelector('#viewProf h1') && document.querySelector('#viewProf h1').textContent,
    chapters: document.querySelectorAll('#viewProf .tcard').length,
    modules: document.querySelectorAll('#viewProf .module').length,
    back: !!document.querySelector('#viewProf .prof-back'),
  }));
  console.log('TOC:', JSON.stringify(toc));

  await page.evaluate(() => { location.hash = '#/consegna/d17'; });
  await page.waitForTimeout(600);
  const chap = await page.evaluate(() => {
    const rows = document.querySelectorAll('#viewChapter .row, #viewChapter .dline');
    const noZh = [];
    rows.forEach(r => { const it = r.querySelector('.it.txt'); const zh = r.querySelector('.zh.txt'); if (it && !zh) noZh.push(it.textContent.trim().slice(0, 40)); });
    return { title: document.querySelector('#viewChapter .chap-tt h1') && document.querySelector('#viewChapter .chap-tt h1').textContent,
             rows: rows.length, noZh: noZh.length, noZhSample: noZh.slice(0, 5),
             audioAttr: window.IT.ALL.filter(x => x.prof.id === 'consegna').length };
  });
  console.log('CHAPTER d17:', JSON.stringify(chap));

  // 点击发音
  const click = await page.evaluate(() => new Promise(res => {
    const el = document.querySelector('#viewChapter .it.txt');
    if (!el) return res({ err: 'no target' });
    const t0 = performance.now();
    el.click();
    const a = window.IT.audioEl;
    const f = () => { a.removeEventListener('playing', f); res({ ms: Math.round(performance.now() - t0), src: a.src.split('/').pop(), ready: a.readyState }); };
    a.addEventListener('playing', f);
    if (!a.paused) f();
    setTimeout(() => { a.removeEventListener('playing', f); res({ ms: -1, src: a.src.split('/').pop(), ready: a.readyState }); }, 3000);
  }));
  console.log('CLICK:', JSON.stringify(click));

  // 移动端零溢出
  for (const vw of [390, 360, 320]) {
    const mp = await browser.newPage({ viewport: { width: vw, height: 844 } });
    const bad = [];
    for (const hash of ['#/consegna', '#/consegna/d01', '#/consegna/d17', '#/consegna/d22']) {
      await mp.goto(URL + hash, { waitUntil: 'load' });
      await mp.waitForTimeout(250);
      const r = await mp.evaluate((vw) => {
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
      if (r.length) bad.push({ hash, els: r });
    }
    console.log('MOBILE', vw, bad.length ? JSON.stringify(bad) : 'OK 零溢出');
    await mp.close();
  }
  console.log('ERRORS:', errs.length, errs.slice(0, 5));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
