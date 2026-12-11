// Service Worker notification click listener for PrzerwaPro
// All break notifications (Start return-time, Warning, Limit, Overtime) are now delivered
// exclusively via real OneSignal Cloud Web Push (no fake local timers or freezing bars).

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('./');
      }
    })
  );
});

// Clean up any leftover legacy scheduled notifications from older app versions
self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'CANCEL_BREAK_ALARMS') return;
  try {
    if (self.registration.getNotifications) {
      self.registration.getNotifications({ includeTriggered: true }).then((notifs) => {
        if (notifs) {
          notifs.forEach((n) => {
            if (
              n.tag === 'break-warning-scheduled' ||
              n.tag === 'break-limit-scheduled' ||
              n.tag === 'przerwa-persistent-control'
            ) {
              n.close();
            }
          });
        }
      });
    }
  } catch {}
});
