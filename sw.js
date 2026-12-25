// Worker Web Push iProMx. Aucun cache de pages ni de fichiers.
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {body:event.data ? event.data.text() : ''}; }
  event.waitUntil(self.registration.showNotification(data.title || 'iProMx', {
    body: data.body || '', icon: data.icon || 'https://ik.imagekit.io/ipromx/images/logo192.webp',
    tag: data.tag || 'ipromx', data: {url:data.url || '/'}
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  let url = new URL('/', self.location.origin);
  try { const target = new URL(event.notification.data?.url || '/', self.location.origin); if (target.origin === self.location.origin) url = target; } catch {}
  event.waitUntil(self.clients.matchAll({type:'window', includeUncontrolled:true}).then(async clients => {
    const client = clients.find(c => new URL(c.url).origin === self.location.origin);
    if (client) { await client.navigate(url.href); return client.focus(); }
    return self.clients.openWindow(url.href);
  }));
});
