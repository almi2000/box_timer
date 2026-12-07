'use strict';
const CACHE = 'box-timer-v2';
const ROOT = self.registration.scope;
const ASSETS = ['index.html','sound.js','manifest.json','icon-192.png','icon-512.png'];
const urlOf = path => new URL(path, ROOT).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(path => new Request(urlOf(path), { cache:'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(key => key.startsWith('box-timer-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(ROOT)) return;
  const clean = new URL(request.url);
  clean.search = '';
  const offlineKey = request.mode === 'navigate' ? urlOf('index.html') : clean.href;
  if (request.mode !== 'navigate' && !ASSETS.some(path => urlOf(path) === offlineKey)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(offlineKey, response.clone()).catch(() => {});
      return response;
    } catch {
      return await cache.match(offlineKey) || Response.error();
    }
  })());
});
