/* 뮨췌기 서비스 워커: 페이지는 늘 최신을 먼저 받고, 인터넷이 없을 때만 저장본을 씁니다. */
const CACHE = 'muncheggi-v2';
const FONT_CACHE = 'muncheggi-fonts';
const FONT_MAX = 400; // 글꼴 조각은 쓸수록 쌓이므로 오래된 것부터 지워 개수를 제한
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const FONT_HOST = /(^|\.)fonts\.(googleapis|gstatic)\.com$|(^|\.)cdn\.jsdelivr\.net$/;

self.addEventListener('install', e => {
  // 파일 하나가 없어도 설치가 통째로 실패하지 않도록 하나씩 담는다
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('muncheggi-') && k !== CACHE && k !== FONT_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function trim(name, max) {
  const c = await caches.open(name);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  if (same && url.searchParams.has('v')) return; // 새 버전 확인 요청은 그대로 통과

  if (req.mode === 'navigate' || (same && url.pathname.endsWith('.html'))) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put('./index.html', copy))); }
      return res;
    }).catch(() => caches.match('./index.html').then(hit => hit || caches.match('./'))));
    return;
  }

  const font = FONT_HOST.test(url.hostname);
  if (!same && !font) return;
  const name = font ? FONT_CACHE : CACHE;
  // 저장본이 있으면 바로 쓰고, 뒤에서 새 파일로 바꿔 둔다 (서비스 워커가 그 전에 꺼지지 않게 waitUntil)
  let save = Promise.resolve();
  const net = fetch(req).then(res => {
    if (res && (res.ok || res.type === 'opaque')) {
      const copy = res.clone();
      save = caches.open(name).then(c => c.put(req, copy)).then(() => font ? trim(FONT_CACHE, FONT_MAX) : null);
    }
    return res;
  });
  e.waitUntil(net.then(() => save).catch(() => {}));
  e.respondWith(caches.match(req).then(hit => hit || net));
});
