import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import webpush from 'web-push';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = http.createServer(app);
const PORT = 3000;

app.use(express.json());

// Initialize VAPID Keys for Web Push
let vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
let vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
const vapidPath = path.resolve(__dirname, '.vapid.json');

if (!vapidPublicKey || !vapidPrivateKey) {
  if (fs.existsSync(vapidPath)) {
    try {
      const saved = JSON.parse(fs.readFileSync(vapidPath, 'utf-8'));
      vapidPublicKey = saved.publicKey;
      vapidPrivateKey = saved.privateKey;
    } catch (e) {
      // Ignore
    }
  }
  if (!vapidPublicKey || !vapidPrivateKey) {
    const keys = webpush.generateVAPIDKeys();
    vapidPublicKey = keys.publicKey;
    vapidPrivateKey = keys.privateKey;
    try {
      fs.writeFileSync(vapidPath, JSON.stringify(keys, null, 2));
    } catch (e) {
      // Ignore
    }
  }
}

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:marciniakk018@gmail.com',
  vapidPublicKey!,
  vapidPrivateKey!
);

// Map to keep track of active scheduled push notifications
interface ScheduledJob {
  warningTimer?: NodeJS.Timeout;
  limitTimer?: NodeJS.Timeout;
}
const scheduledJobs = new Map<string, ScheduledJob>();

// Public key endpoint for client subscriptions
app.get('/api/push/public-key', (_req, res) => {
  res.json({ success: true, publicKey: vapidPublicKey });
});

// Schedule push alarm for ongoing break
app.post('/api/push/schedule', (req, res) => {
  const { subscription, warningTimeMs, limitTimeMs, warningMinutes = 3, allowanceMinutes = 30 } = req.body;

  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ success: false, error: 'Brak prawidłowej subskrypcji Web Push.' });
  }

  const endpoint = subscription.endpoint;

  // Clear existing job for this client if any
  const existingJob = scheduledJobs.get(endpoint);
  if (existingJob) {
    if (existingJob.warningTimer) clearTimeout(existingJob.warningTimer);
    if (existingJob.limitTimer) clearTimeout(existingJob.limitTimer);
    scheduledJobs.delete(endpoint);
  }

  const now = Date.now();
  const warningDelay = Math.max(0, (warningTimeMs || 0) - now);
  const limitDelay = Math.max(0, (limitTimeMs || 0) - now);

  const job: ScheduledJob = {};

  if (warningTimeMs && warningDelay > 0) {
    job.warningTimer = setTimeout(async () => {
      try {
        await webpush.sendNotification(
          subscription,
          JSON.stringify({
            title: '⚠️ Zbliża się koniec przerwy!',
            body: `Zostały ${warningMinutes} minuty z limitu przerwy (${allowanceMinutes} min). Czas wracać!`,
            tag: 'break-warning-push',
            vibrate: [400, 150, 400, 150, 600],
            icon: '/pwa-192x192.png',
            badge: '/icon.svg',
            data: { url: '/?mode=widget' },
          })
        );
      } catch (err: any) {
        console.warn('[WebPush] Błąd wysyłania ostrzeżenia:', err.message);
      }
    }, warningDelay);
  }

  if (limitTimeMs && limitDelay > 0) {
    job.limitTimer = setTimeout(async () => {
      try {
        await webpush.sendNotification(
          subscription,
          JSON.stringify({
            title: '⏰ Limit przerwy wykorzystany!',
            body: `Twój limit ${allowanceMinutes} minut na dzisiaj właśnie się skończył. Wracaj do stanowiska!`,
            tag: 'break-limit-push',
            vibrate: [1000, 300, 1000, 300, 1500],
            icon: '/pwa-192x192.png',
            badge: '/icon.svg',
            data: { url: '/?mode=widget' },
          })
        );
      } catch (err: any) {
        console.warn('[WebPush] Błąd wysyłania limitu:', err.message);
      }
    }, limitDelay);
  }

  scheduledJobs.set(endpoint, job);
  res.json({
    success: true,
    warningScheduledInSec: Math.round(warningDelay / 1000),
    limitScheduledInSec: Math.round(limitDelay / 1000),
  });
});

// Cancel scheduled push alarm when user stops break early
app.post('/api/push/cancel', (req, res) => {
  const { endpoint } = req.body;
  if (endpoint && scheduledJobs.has(endpoint)) {
    const job = scheduledJobs.get(endpoint)!;
    if (job.warningTimer) clearTimeout(job.warningTimer);
    if (job.limitTimer) clearTimeout(job.limitTimer);
    scheduledJobs.delete(endpoint);
  }
  res.json({ success: true });
});

// Send immediate test push to device
app.post('/api/push/test', async (req, res) => {
  const { subscription } = req.body;
  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ success: false, error: 'Brak subskrypcji Web Push.' });
  }

  try {
    await webpush.sendNotification(
      subscription,
      JSON.stringify({
        title: '🔔 Test Web Push z serwera!',
        body: 'Powiadomienia Push z chmury działają poprawnie nawet po uśpieniu telefonu!',
        tag: 'test-push-notification',
        vibrate: [500, 200, 500, 200, 500],
        icon: '/pwa-192x192.png',
        badge: '/icon.svg',
        data: { url: '/?mode=widget' },
      })
    );
    res.json({ success: true });
  } catch (err: any) {
    console.error('[WebPush] Test notification error:', err);
    res.status(500).json({
      success: false,
      error: err.message || 'Błąd wysyłania powiadomienia Push.',
    });
  }
});

// Proxy for Google Chat Webhooks to bypass browser CORS restrictions
app.post('/api/webhook/google-chat', async (req, res) => {
  const { webhookUrl, text, threadKey } = req.body;

  if (!webhookUrl || typeof webhookUrl !== 'string') {
    return res.status(400).json({ success: false, error: 'Brak wymaganego adresu URL webhooka.' });
  }

  if (!webhookUrl.startsWith('https://chat.googleapis.com/') && !webhookUrl.startsWith('https://')) {
    return res.status(400).json({ success: false, error: 'Nieprawidłowy adres URL webhooka. Oczekiwano https://...' });
  }

  try {
    let targetUrl = webhookUrl;
    if (threadKey) {
      const urlObj = new URL(targetUrl);
      urlObj.searchParams.set('threadKey', threadKey);
      targetUrl = urlObj.toString();
    }

    const payload = {
      text: text || 'Powiadomienie z PrzerwaPro',
    };

    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return res.status(response.status).json({
        success: false,
        error: `Błąd Google Chat (${response.status}): ${errorText}`,
      });
    }

    const data = await response.json();
    return res.json({ success: true, data });
  } catch (error: any) {
    console.error('Webhook proxy error:', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'Wystąpił błąd podczas wysyłania webhooka.',
    });
  }
});

// Proxy for Google Apps Script to bypass browser CORS in dev/preview & provide rich diagnostics
app.post('/api/sheets/proxy', async (req, res) => {
  const { scriptUrl, action = 'ping', userName, breakData } = req.body;

  if (!scriptUrl || typeof scriptUrl !== 'string') {
    return res.status(400).json({ success: false, message: 'Brak adresu URL skryptu.' });
  }

  let cleanUrl = scriptUrl.trim().replace(/^["']|["']$/g, '');
  if (cleanUrl.includes('/a/macros/')) {
    cleanUrl = cleanUrl.replace(/\/a\/macros\/[^/]+\/s\//, '/macros/s/');
  }
  if (cleanUrl.includes('/edit')) {
    cleanUrl = cleanUrl.replace(/\/edit.*$/, '/exec');
  }
  if (cleanUrl.endsWith('/dev')) {
    cleanUrl = cleanUrl.replace(/\/dev$/, '/exec');
  }
  if (cleanUrl.includes('/macros/s/') && !cleanUrl.endsWith('/exec')) {
    cleanUrl = cleanUrl.replace(/\/+$/, '') + '/exec';
  }

  try {
    if (action === 'ping' || action === 'get_breaks') {
      const urlObj = new URL(cleanUrl);
      urlObj.searchParams.set('action', action);
      if (userName) urlObj.searchParams.set('userName', userName);

      const response = await fetch(urlObj.toString(), {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'PrzerwaPro-Sync-Agent/1.6.0',
        },
        redirect: 'follow',
      });

      const text = await response.text();

      // Check if redirected to ADEO / Leroy Merlin corporate SSO (idpb2e)
      if (text.includes('idpb2e') || text.includes('Authentication page') || text.includes('adeo.com')) {
        return res.json({
          success: false,
          requiresAuth: true,
          message: '⚠️ Wykryto blokadę logowania ADEO SSO (idpb2e)!\n\nTwój arkusz znajduje się na Dysku ADEO. Aby aplikacja mogła do niego zapisywać bez blokady portalu logowania:\n\n1. W Arkuszu ADEO wejdź w: Rozszerzenia ➔ Apps Script.\n2. Kliknij: Wdróż ➔ Zarządzaj wdrożeniami (ikona ołówka - Edytuj).\n3. W polu „Wersja” wybierz: Nowa wersja.\n4. W polu „Kto ma dostęp” (Who has access) zmień z „Każdy w organizacji ADEO” na: „Każdy” (Anyone)!\n5. Upewnij się, że „Wykonaj jako” to: „Ja”.\n\nArkusz nadal w 100% pozostanie w Twojej domenie ADEO, ale Google zezwoli na zapis przerw bez przekierowania do idpb2e.',
        });
      }

      // Check if redirected to standard Google Accounts login (meaning "Who has access" is not "Anyone")
      if (text.includes('accounts.google.com') || text.includes('Sign in') || text.includes('Zaloguj się') || text.includes('ServiceLogin')) {
        return res.json({
          success: false,
          requiresAuth: true,
          message: 'Arkusz wymaga zalogowania! W Apps Script w ustawieniach wdrożenia zmień pole "Kto ma dostęp" (Who has access) na "Każdy" (Anyone), a nie "Tylko ja".',
        });
      }

      try {
        const json = JSON.parse(text);
        return res.json(json);
      } catch {
        return res.json({
          success: false,
          message: `Odpowiedź z Apps Script nie jest JSON-em: ${text.slice(0, 150)}...`,
        });
      }
    } else if (action === 'record_break') {
      const payload = {
        action: 'record_break',
        userName: userName || 'Pracownik',
        break: breakData || {},
      };

      const response = await fetch(cleanUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=UTF-8',
        },
        body: JSON.stringify(payload),
        redirect: 'follow',
      });

      const text = await response.text();
      try {
        const json = JSON.parse(text);
        return res.json(json);
      } catch {
        return res.json({
          success: true,
          message: 'Zapisano przerwę w Arkuszu Google.',
        });
      }
    }

    return res.status(400).json({ success: false, message: 'Nieznana akcja skryptu.' });
  } catch (err: any) {
    console.error('[SheetsProxy] Error:', err);
    return res.status(500).json({
      success: false,
      message: `Błąd serwera proxy: ${err?.message || 'Nieznany błąd'}`,
    });
  }
});

// =========================================================================
// OneSignal Web Push API Proxy (secrets stay strictly in server process.env)
// =========================================================================
const ONESIGNAL_API_URL = 'https://api.onesignal.com/notifications';
const ONESIGNAL_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

function getOneSignalEnv() {
  const appId = (process.env.ONESIGNAL_APP_ID || '').trim();
  const restApiKey = (process.env.ONESIGNAL_REST_API_KEY || '').trim();
  return {
    appId,
    restApiKey,
    configured: Boolean(appId && restApiKey),
  };
}

async function callOneSignalCreate(
  appId: string,
  restApiKey: string,
  payload: Record<string, unknown>
) {
  const response = await fetch(ONESIGNAL_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      Authorization: `Key ${restApiKey}`,
    },
    body: JSON.stringify({
      app_id: appId,
      ...payload,
    }),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

// Public config check — NEVER exposes ONESIGNAL_REST_API_KEY
app.get('/api/onesignal/config', (_req, res) => {
  const { appId, configured } = getOneSignalEnv();
  return res.json({
    success: true,
    configured,
    appId: configured ? appId : null,
  });
});

// Schedule warning and limit push notifications with send_after
app.post('/api/onesignal/schedule', async (req, res) => {
  const { appId, restApiKey, configured } = getOneSignalEnv();
  if (!configured) {
    return res.status(503).json({
      success: false,
      message: 'Brak zmiennych ONESIGNAL_APP_ID i ONESIGNAL_REST_API_KEY na serwerze.',
    });
  }

  const {
    subscriptionId,
    warningTimeIso,
    limitTimeIso,
    overtimeTimeIso,
    sendStartPush = false,
    startTimeLabel = '',
    returnTimeLabel = '',
    remainingMinutes,
    warningMinutes = 3,
    allowanceMinutes = 30,
    appUrl,
  } = req.body || {};

  if (typeof subscriptionId !== 'string' || !ONESIGNAL_ID_REGEX.test(subscriptionId)) {
    return res.status(400).json({ success: false, message: 'Brak prawidłowego subscriptionId.' });
  }

  const safeWarningMin = Math.max(1, Math.min(60, Number(warningMinutes) || 3));
  const safeAllowanceMin = Math.max(1, Math.min(240, Number(allowanceMinutes) || 30));
  const safeRemainingMin = Math.max(0, Math.min(240, Number(remainingMinutes) || safeAllowanceMin));
  const safeStartTime = typeof startTimeLabel === 'string' ? startTimeLabel.slice(0, 10) : '';
  const safeReturnTime = typeof returnTimeLabel === 'string' ? returnTimeLabel.slice(0, 10) : '';
  const safeAppUrl =
    typeof appUrl === 'string' && appUrl.startsWith('https://') ? appUrl : undefined;

  const now = Date.now();
  const maxFuture = now + 24 * 60 * 60 * 1000;
  const notificationIds: string[] = [];
  const errors: unknown[] = [];

  const sendOrSchedule = async (
    isoTime: unknown,
    title: string,
    message: string,
    topic: string,
    immediate = false
  ) => {
    let sendAfter: string | undefined;
    if (!immediate) {
      if (typeof isoTime !== 'string') return;
      const ts = Date.parse(isoTime);
      if (Number.isNaN(ts) || ts <= now + 5000 || ts > maxFuture) return;
      sendAfter = new Date(ts).toISOString();
    }

    const result = await callOneSignalCreate(appId, restApiKey, {
      include_subscription_ids: [subscriptionId],
      target_channel: 'push',
      headings: { pl: title, en: title },
      contents: { pl: message, en: message },
      ...(sendAfter ? { send_after: sendAfter } : {}),
      priority: 10,
      ttl: 3600,
      web_push_topic: topic,
      ...(safeAppUrl ? { web_url: safeAppUrl } : {}),
    });

    if (result.ok && result.data && typeof result.data.id === 'string') {
      if (!immediate) {
        notificationIds.push(result.data.id);
      }
    } else {
      errors.push(result.data?.errors || `HTTP ${result.status}`);
    }
  };

  try {
    if (sendStartPush && safeReturnTime) {
      await sendOrSchedule(
        null,
        `☕ Przerwa w toku • Powrót o ${safeReturnTime}`,
        `${safeStartTime ? `Start: ${safeStartTime} • ` : ''}Pozostało: ${safeRemainingMin} min. Alarm załączy się ${safeWarningMin} min przed końcem.`,
        'przerwapro-status',
        true
      );
    }

    await sendOrSchedule(
      warningTimeIso,
      `⚠️ Zostały tylko ${safeWarningMin} min przerwy!`,
      `${safeReturnTime ? `Powrót o ${safeReturnTime} • ` : ''}Kończy się limit (${safeAllowanceMin} min). Czas wracać!`,
      'przerwapro-warning',
      false
    );

    await sendOrSchedule(
      limitTimeIso,
      '⏰ Koniec przerwy! Limit wykorzystany!',
      `Twój limit ${safeAllowanceMin} min właśnie się skończył${safeReturnTime ? ` (${safeReturnTime})` : ''}. Wracaj na stanowisko!`,
      'przerwapro-limit',
      false
    );

    await sendOrSchedule(
      overtimeTimeIso,
      '🚨 Przekroczono czas przerwy o 5 min!',
      'Przerwa nadal trwa w PrzerwaPro — pamiętaj kliknąć STOP i wrócić na stanowisko!',
      'przerwapro-overtime',
      false
    );

    return res.json({
      success: notificationIds.length > 0 || Boolean(sendStartPush),
      notificationIds,
      errors: errors.length ? errors : undefined,
    });
  } catch (err: any) {
    console.error('[OneSignal] Schedule error:', err);
    return res.status(500).json({
      success: false,
      message: 'Błąd komunikacji z OneSignal podczas planowania alarmu.',
    });
  }
});

// Cancel scheduled push notifications when break ends early
app.post('/api/onesignal/cancel', async (req, res) => {
  const { appId, restApiKey, configured } = getOneSignalEnv();
  if (!configured) {
    return res.json({ success: false, cancelled: [] });
  }

  const rawIds = Array.isArray(req.body?.notificationIds) ? req.body.notificationIds.slice(0, 10) : [];
  const cancelled: string[] = [];

  for (const id of rawIds) {
    if (typeof id !== 'string' || !ONESIGNAL_ID_REGEX.test(id)) continue;
    try {
      const cancelUrl = `${ONESIGNAL_API_URL}/${encodeURIComponent(id)}?app_id=${encodeURIComponent(appId)}`;
      const response = await fetch(cancelUrl, {
        method: 'DELETE',
        headers: {
          Authorization: `Key ${restApiKey}`,
        },
      });
      if (response.ok) {
        cancelled.push(id);
      }
    } catch {
      // Ignore individual cancel failures (notification may already have fired)
    }
  }

  return res.json({ success: true, cancelled });
});

// Send delayed test push notification so user can minimize the app and verify sound + banner
app.post('/api/onesignal/test', async (req, res) => {
  const { appId, restApiKey, configured } = getOneSignalEnv();
  if (!configured) {
    return res.status(503).json({
      success: false,
      message: 'Brak zmiennych ONESIGNAL_APP_ID i ONESIGNAL_REST_API_KEY na serwerze.',
    });
  }

  const { subscriptionId, delaySeconds = 5, appUrl } = req.body || {};
  if (typeof subscriptionId !== 'string' || !ONESIGNAL_ID_REGEX.test(subscriptionId)) {
    return res.status(400).json({ success: false, message: 'Brak prawidłowego subscriptionId.' });
  }

  const clampedDelay = Math.max(0, Math.min(60, Number(delaySeconds) || 0));
  const safeAppUrl =
    typeof appUrl === 'string' && appUrl.startsWith('https://') ? appUrl : undefined;

  try {
    const result = await callOneSignalCreate(appId, restApiKey, {
      include_subscription_ids: [subscriptionId],
      target_channel: 'push',
      headings: {
        pl: '🔔 Test Push PrzerwaPro działa!',
        en: '🔔 Test Push PrzerwaPro works!',
      },
      contents: {
        pl:
          clampedDelay > 0
            ? `Powiadomienie dotarło z opóźnieniem ${clampedDelay}s — działa nawet przy zminimalizowanej aplikacji!`
            : 'Prawdziwe powiadomienia Push (OneSignal) są aktywne z dźwiękiem systemowym!',
        en: 'OneSignal Push notifications are active!',
      },
      priority: 10,
      ttl: 300,
      ...(clampedDelay > 0
        ? { send_after: new Date(Date.now() + clampedDelay * 1000).toISOString() }
        : {}),
      ...(safeAppUrl ? { web_url: safeAppUrl } : {}),
    });

    if (result.ok && result.data?.id) {
      return res.json({
        success: true,
        notificationId: result.data.id,
        message:
          clampedDelay > 0
            ? `Zaplanowano testowe powiadomienie za ${clampedDelay} sekund! Teraz zminimalizuj aplikację i poczekaj na dźwięk.`
            : 'Wysłano testowe powiadomienie Push!',
      });
    }

    return res.status(502).json({
      success: false,
      message: `Błąd OneSignal (${result.status}): ${JSON.stringify(result.data?.errors || result.data)}`,
    });
  } catch (err: any) {
    console.error('[OneSignal] Test error:', err);
    return res.status(500).json({
      success: false,
      message: 'Błąd wysyłania testu Push przez OneSignal.',
    });
  }
});

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      configFile: path.resolve(__dirname, 'vite.config.ts'),
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files from dist
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PrzerwaPro server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
