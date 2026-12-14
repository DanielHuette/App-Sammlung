/*
  Push-Empfang im Service Worker (per importScripts in die erzeugte sw.js eingebunden).
  Nutzdaten: { title, body, url, tag }; url ist ein Bereich der App wie „#/chat?nachricht=…“.
*/
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'KI Stammtisch Münster', body: event.data ? event.data.text() : '' };
  }
  const scope = self.registration.scope;
  event.waitUntil(
    self.registration.showNotification(data.title || 'KI Stammtisch Münster', {
      body: data.body || '',
      tag: data.tag || undefined,
      icon: new URL('icons/icon-192.png', scope).href,
      badge: new URL('icons/favicon-48.png', scope).href,
      lang: 'de',
      data: { url: new URL(data.url || '#/ideen', scope).href },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url.startsWith(self.registration.scope));
      if (open) {
        return open.focus().then((client) => (client && 'navigate' in client ? client.navigate(target) : undefined));
      }
      return self.clients.openWindow(target);
    }),
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => windows.forEach((client) => client.postMessage({ typ: 'push-abo-geaendert' }))),
  );
});
