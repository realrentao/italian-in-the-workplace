/* 验证预热：进入章节后应自动后台 fetch 本章音频；点读命中缓存 */
const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const audioReqs = [];
  page.on('request', r => { if (r.url().includes('/audio/')) audioReqs.push(r.url().split('/').pop()); });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(400);

  // 检查 app.js 是否含 Warmup
  const hasWarm = await page.evaluate(() => !!(window.IT && window.IT.player));
  console.log('player ready:', hasWarm);

  // 进入美甲第一章
  audioReqs.length = 0;
  await page.evaluate(() => { location.hash = '#/nail/n01'; });
  await page.waitForTimeout(2500);
  console.log('进入 n01 后 2.5s 内音频请求数:', audioReqs.length);
  console.log('  样例:', audioReqs.slice(0, 6).join(', '));

  // 再进纹眉第一章
  audioReqs.length = 0;
  await page.evaluate(() => { location.hash = '#/brow/b01'; });
  await page.waitForTimeout(2500);
  console.log('进入 b01 后 2.5s 内音频请求数:', audioReqs.length);
  await browser.close();
})();
