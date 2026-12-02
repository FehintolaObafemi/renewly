/*
 * Part of the service worker (vite.config.ts adds it to the generated one).
 *
 * A reminder shown through the service worker stays in the device's list of notifications
 * after Renewly is closed. This makes a click on it lead somewhere: to the tab or window
 * that Renewly is open in, or to a new one when it has been closed.
 */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url.startsWith(self.registration.scope));
      return open ? open.focus() : self.clients.openWindow(self.registration.scope);
    }),
  );
});
