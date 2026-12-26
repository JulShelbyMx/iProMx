// Worker Web Push iProMx. Aucun cache de pages ni de fichiers.
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }

  event.waitUntil(self.registration.showNotification(data.title || 'iProMx', {
    body: data.body || '',
    icon: data.icon || 'https://ik.imagekit.io/ipromx/images/logo192.webp',
    image: data.image || undefined,
    tag: data.tag || 'ipromx',
    data: { url: data.url || '/' }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();

  let target;
  try {
    target = new URL(
      event.notification.data?.url || '/',
      self.location.origin
    );
  } catch {
    target = new URL('/', self.location.origin);
  }

  // Sécurité : seules les destinations HTTPS sont autorisées.
  if (target.protocol !== 'https:') {
    target = new URL('/', self.location.origin);
  }

  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    });

    // Destination interne : réutiliser iProMx si déjà ouvert.
    if (target.origin === self.location.origin) {
      const client = clients.find(c =>
        new URL(c.url).origin === self.location.origin
      );

      if (client) {
        const navigated = await client.navigate(target.href);
        return (navigated || client).focus();
      }
    }

    // Destination externe ou aucune fenêtre existante.
    return self.clients.openWindow(target.href);
  })());
});
