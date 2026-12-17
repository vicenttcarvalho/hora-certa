// Displays notifications on mobile browsers that require a service worker.
// Scheduling stays in the open page; this worker does not schedule background alarms.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const appURL = new URL('./', self.location.href);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = windows.find(window => window.url.startsWith(appURL.href));
    if (client) return client.focus();
    return self.clients.openWindow(appURL.href);
  })());
});
