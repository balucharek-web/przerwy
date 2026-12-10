// PrzerwaPro OneSignal Service Worker
// Opcja 4: Powiadomienie START ("Przerwa w toku • Powrót o HH:MM") przychodzi po cichu
// (bez dźwięku i wibracji), natomiast alarmy 3 min, 0 min, +5 min oraz Test Push
// grają pełnym głośnym dźwiękiem systemowym i wibracją.
(function () {
  try {
    var proto = self.ServiceWorkerRegistration && self.ServiceWorkerRegistration.prototype;
    if (!proto || typeof proto.showNotification !== 'function') return;
    var originalShowNotification = proto.showNotification;

    proto.showNotification = function (title, options) {
      try {
        var opts = options ? Object.assign({}, options) : {};
        var titleStr = String(title || '');
        var tagStr = String(opts.tag || '');
        var isStartStatus =
          tagStr === 'przerwapro-status' ||
          titleStr.indexOf('Przerwa w toku') !== -1;

        if (isStartStatus) {
          opts.silent = true;
          opts.renotify = false;
          if ('vibrate' in opts) {
            delete opts.vibrate;
          }
        }
        return originalShowNotification.call(this, title, opts);
      } catch (e) {
        return originalShowNotification.call(this, title, options);
      }
    };
  } catch (e) {
    // Fallback to default OneSignal behavior
  }
})();

importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");
