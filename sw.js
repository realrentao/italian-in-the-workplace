/* 意大利语职场实战站 — 静态壳 + 音频持久缓存（秒开版 v3）
   GitHub Pages 默认 Cache-Control: max-age=600（仅 10 分钟），
   本 SW 把静态壳（含 data.js）与点读过的 mp3 常驻 Cache Storage：
   - 静态壳 Cache-First + 后台静默刷新（Stale-While-Revalidate）：二次打开 0 网络等待、界面秒开；
   - 音频缓存 key 独立固定，不随壳版本升级而清空，保住已缓存音频；
   - 版本升级时 install 并行预缓存最新 CORE 到新 SHELL，activate 清理旧壳并立即接管。
   兼容 file://（不注册 SW，由内存热池 + 浏览器缓存兜底）。 */
(function () {
  'use strict';
  var V = 'itprof-v3';
  var AUDIO = 'itprof-v2-audio';      // 沿用 v2 音频缓存名，升级不清空已缓存音频
  var SHELL = V + '-shell';
  var BASE = new URL('./', self.location.href).href;
  var CORE = ['./', './index.html', './css/style.css', './data/data.js', './js/app.js', './js/study.js', './sw.js'];

  self.addEventListener('install', function (e) {
    e.waitUntil((async function () {
      var c = await caches.open(SHELL);
      await Promise.all(CORE.map(function (u) {
        return c.add(new URL(u, BASE).href).catch(function () {});
      }));
      await self.skipWaiting();
    })());
  });

  self.addEventListener('activate', function (e) {
    e.waitUntil((async function () {
      var keys = await caches.keys();
      await Promise.all(keys.filter(function (k) {
        return k.indexOf('itprof-') === 0 && k.indexOf('-audio') < 0 && k !== SHELL;
      }).map(function (k) { return caches.delete(k); }));
      await self.clients.claim();
    })());
  });

  self.addEventListener('fetch', function (e) {
    var req = e.request;
    if (req.method !== 'GET') return;
    var url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    var key = url.origin + url.pathname;

    // 音频：Cache-First；未命中时去掉 Range 拉整段（单个 16~86KB），
    // 一次请求既交给播放器、又写入缓存，避免 Range 双请求在跨境网络下翻倍拥塞。
    if (url.pathname.toLowerCase().slice(-4) === '.mp3') {
      e.respondWith((async function () {
        var cache = await caches.open(AUDIO);
        var hit = await cache.match(key);
        if (hit) return hit;
        var resp = await fetch(new Request(url.href, { headers: {} }));
        if (resp.ok && resp.status === 200) e.waitUntil(cache.put(key, resp.clone()));
        return resp;
      })());
      return;
    }

    // 静态壳：Cache-First + 后台静默刷新。
    // 命中即返回（0 网络延迟，界面秒开），同时在后台拉取最新版本写回缓存，
    // 下次打开就是最新版；离线或首次未命中时回退网络 / index.html 兜底。
    e.respondWith((async function () {
      var cache = await caches.open(SHELL);
      var hit = await cache.match(req);
      var net = fetch(req).then(function (resp) {
        if (resp && resp.ok) e.waitUntil(cache.put(req, resp.clone()));
        return resp;
      }).catch(function () { return null; });
      if (hit) { e.waitUntil(net); return hit; }
      var resp = await net;
      if (resp) return resp;
      return (await cache.match(new URL('./index.html', BASE).href)) || Response.error();
    })());
  });
})();
