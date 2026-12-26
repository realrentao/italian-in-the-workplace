/* 意大利语职场实战站 — 音频与静态壳持久缓存
   GitHub Pages 默认 Cache-Control: max-age=600（仅 10 分钟），
   本 SW 将点读/预热过的 mp3 常驻 Cache Storage，点击发音命中本地、0 网络延迟。
   兼容 file://（不注册 SW，由内存热池 + 浏览器缓存兜底）。 */
(function () {
  'use strict';
  var V = 'itprof-v2';
  var AUDIO = V + '-audio';
  var SHELL = V + '-shell';
  var BASE = new URL('./', self.location.href).href;
  var CORE = ['./', './index.html', './css/style.css', './data/data.js', './js/app.js', './js/study.js'];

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
        return k.indexOf('itprof-') === 0 && k !== AUDIO && k !== SHELL;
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

    // 静态壳：Network-First，保证上线更新即时生效，断网时回退缓存
    e.respondWith((async function () {
      var cache = await caches.open(SHELL);
      try {
        var resp = await fetch(req);
        if (resp.ok) e.waitUntil(cache.put(req, resp.clone()));
        return resp;
      } catch (err) {
        return (await cache.match(req)) || (await cache.match(new URL('./index.html', BASE).href)) || Response.error();
      }
    })());
  });
})();
