'use strict';
const target = new URL('./#rain', self.location.href).href;
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let body = '';
    try {const data = event.data.json(); if (typeof data.body === 'string') body = data.body.slice(0, 220);} catch (_) {}
    if (!body) return;
    await self.registration.showNotification('Weather', {body, tag:'hava-uyarisi'});
    if (typeof self.navigator.setAppBadge === 'function') {
      try {await self.navigator.setAppBadge(1);} catch (_) {}
    }
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const destination = new URL(target);
    for (const client of await self.clients.matchAll({type:'window', includeUncontrolled:true})) {
      const current = new URL(client.url);
      if (current.origin !== destination.origin || current.pathname !== destination.pathname) continue;
      try {await client.focus(); client.postMessage({type:'hava-rain'}); return;} catch (_) {}
    }
    await self.clients.openWindow(target);
  })());
});
