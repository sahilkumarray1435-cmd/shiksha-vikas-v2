/* =====================================================================
   SHIKSHA VIKAS V2 — SERVICE WORKER (Offline App Shell + Auto-Sync Push)
   Isolated Cache Names: 'sv2-shell-v2' and 'sv2-state' (never touches V1)
   Note: Chapter & Model Set Packs (packs/*.json) are managed in IndexedDB
   (ShikshaVikas_V2_DB), not duplicated in SW Cache Storage.
   ===================================================================== */
const SHELL_CACHE = 'sv2-shell-v2';
const STATE_CACHE = 'sv2-state';
const SHELL_ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(SHELL_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k.startsWith('sv2-shell-') && k !== SHELL_CACHE)
          .map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Let IndexedDB manage packs/*.json directly (always network-fresh when fetched)
  if (url.pathname.includes('/packs/')) return;

  // Network-first (no-cache) for HTML, admin_factory.js, and catalog JSON so updates arrive immediately
  if (
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/admin_factory.js') ||
    url.pathname.includes('/catalog/')
  ) {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req).then(m => m || caches.match('./index.html')))
    );
    return;
  }

  // Cache-first for static shell assets (icons, manifest)
  event.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(SHELL_CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }))
  );
});

// Listen to messages from the app (instant activation + native mobile notification)
self.addEventListener('message', event => {
  const d = event.data || {};
  if (d.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (d.type === 'SHOW_NOTIF') {
    event.waitUntil(
      self.registration.showNotification(d.title || 'Shiksha Vikas Updated ✅', {
        body: d.body || 'New version & questions downloaded and ready offline!',
        icon: './icon-192.png',
        badge: './icon-192.png',
        tag: d.tag || 'sv2-sync-done',
        renotify: true,
        data: { url: './' }
      }).catch(() => {})
    );
  }
});

// Focus or open app when student taps the mobile notification
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if ('focus' in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});

// Optional background sync hooks
self.addEventListener('sync', event => {
  if (event.tag === 'sv-sync') {
    event.waitUntil(
      self.clients.matchAll({ includeUncontrolled: true }).then(clients => {
        clients.forEach(c => c.postMessage({ type: 'SV_CHECK' }));
      })
    );
  }
});

self.addEventListener('periodicsync', event => {
  if (event.tag === 'sv-check') {
    event.waitUntil(
      self.clients.matchAll({ includeUncontrolled: true }).then(clients => {
        clients.forEach(c => c.postMessage({ type: 'SV_CHECK' }));
      })
    );
  }
});

// Firebase Cloud Messaging (Compat SDK v10)
try {
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
  firebase.initializeApp({
    apiKey: "AIzaSyD6mkh9VmhXuHdDuuOA_WiU7a6_M-_1J2k",
    authDomain: "chaudhary-pathshala-ai-50db0.firebaseapp.com",
    databaseURL: "https://chaudhary-pathshala-ai-50db0-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "chaudhary-pathshala-ai-50db0",
    storageBucket: "chaudhary-pathshala-ai-50db0.firebasestorage.app",
    messagingSenderId: "777737644105",
    appId: "1:777737644105:web:5db50aeff45b48f11ab798",
    measurementId: "G-W0P90H7BTW"
  });
  const messaging = firebase.messaging();
  messaging.onBackgroundMessage(payload => {
    const n = (payload && payload.notification) || {};
    const title = n.title || 'Shiksha Vikas';
    const body = n.body || 'App updated with latest questions & corrections. Ready for offline use!';
    self.registration.showNotification(title, {
      body,
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: 'sv2-update',
      renotify: true,
      data: { url: './' }
    });
    self.clients.matchAll({ includeUncontrolled: true }).then(clients => {
      clients.forEach(c => c.postMessage({ type: 'SV_UPDATED', body }));
    });
  });
} catch (e) {
  // Offline install or CDN blocked — core offline SW still works normally
}
