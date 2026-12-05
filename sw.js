/* 离线缓存
 * - 有网时取最新版（网络优先），没网时用缓存 → 发布新版后打开一次就能更新
 * - 听力音频数据（js/listen-audio-data.js，约 2MB）安装时一起缓存，离线也能练听力
 * - 只缓存文件，不碰 localStorage 里的学习记录（成绩/错题/复习进度）
 * 改版后把 VERSION 改一下即可。 */
const VERSION = 'n1-v34-plan-clean';
const CORE = ['./', './index.html', './app.html', './cram.html', './css/style.css?v=22', './js/data.js?v=16', './js/data-extra.js', './js/data-reading.js', './js/data-judge.js', './js/data-core.js', './js/data-vocab.js', './js/data-recent.js', './js/data-paper.js', './js/data-why.js', './js/data-frozen.js', './js/listen-audio.js', './js/engine.js?v=27', './js/app.js?v=28',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'];
const LAZY = ['./js/listen-audio-data.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => {
    await c.addAll(CORE);
    await Promise.all(LAZY.map(f => c.add(f).catch(() => {}))); // 大文件失败不影响安装，播放时会再取
  }));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const put = r => { if (r && r.status === 200) { const c = r.clone(); caches.open(VERSION).then(ca => ca.put(req, c)); } return r; };
  if (url.pathname.endsWith('/listen-audio-data.js') || url.pathname.includes('/icons/')) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(put)));
  } else {
    const revalidate = req.mode === 'navigate' || url.pathname.endsWith('/js/app.js');
    const current = revalidate ? fetch(req, { cache: 'no-cache' }) : fetch(req);
    e.respondWith(current.then(put).catch(() => caches.match(req, { ignoreSearch: true })));
  }
});
