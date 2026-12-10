/**
 * OneSignal Web Push v16 Service for PrzerwaPro
 *
 * Delivers real background Push Notifications (with Android native notification sound & vibration)
 * even when the PWA is minimized, swiped away, or the phone screen is locked.
 *
 * Security model:
 * - Only the public OneSignal App ID lives in the browser.
 * - The secret OneSignal REST API Key is NEVER stored in the browser — all scheduling/canceling
 *   calls go through either the user's Google Apps Script Web App (where keys live in Google
 *   Apps Script Properties) or the built-in Express backend (`/api/onesignal/*`).
 */

const ONESIGNAL_SDK_URL = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
const SCHEDULED_IDS_KEY = 'przerwapro_onesignal_scheduled_ids';
const UUID_OR_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

declare global {
  interface Window {
    OneSignalDeferred?: Array<(OneSignal: any) => void | Promise<void>>;
    OneSignal?: any;
  }
}

export type OneSignalBackendMode = 'server' | 'apps_script' | 'proxy' | 'none';

export interface OneSignalStatus {
  sdkLoaded: boolean;
  initialized: boolean;
  appId: string | null;
  backendConfigured: boolean;
  backendMode: OneSignalBackendMode;
  permission: NotificationPermission | 'unsupported';
  optedIn: boolean;
  subscriptionId: string | null;
  error?: string;
}

let sdkLoadPromise: Promise<void> | null = null;
let initializedAppId: string | null = null;
let initPromise: Promise<any> | null = null;

/**
 * Checks whether a URL points to a Google Apps Script Web App
 */
export function isGoogleAppsScriptUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com' ||
      parsed.pathname.includes('/macros/s/')
    );
  } catch {
    return false;
  }
}

/**
 * Normalizes optional proxy / Google Apps Script URL (strictly https://)
 */
export function normalizeOneSignalProxyUrl(url?: string): string {
  if (!url) return '';
  let trimmed = url.trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  if (!trimmed) return '';

  // Clean corporate domain Google Apps Script URLs (/a/macros/domain.com/s/... -> /macros/s/...)
  if (trimmed.includes('/a/macros/')) {
    trimmed = trimmed.replace(/\/a\/macros\/[^/]+\/s\//, '/macros/s/');
  }
  if (trimmed.includes('script.google.com') && trimmed.includes('/edit')) {
    trimmed = trimmed.replace(/\/edit.*$/, '/exec');
  }
  if (trimmed.includes('script.google.com') && trimmed.endsWith('/dev')) {
    trimmed = trimmed.replace(/\/dev$/, '/exec');
  }
  if (trimmed.includes('/macros/s/') && !trimmed.endsWith('/exec')) {
    trimmed = trimmed.replace(/\/+$/, '') + '/exec';
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

/**
 * Lightweight JSONP GET helper for Google Apps Script fallback on mobile browsers
 */
function jsonpGet(baseUrl: string, params: Record<string, string>, timeoutMs = 8000): Promise<any> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('Brak środowiska przeglądarki'));
      return;
    }

    const cbName = `__ppOsCb_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const urlObj = new URL(baseUrl);
    for (const [k, v] of Object.entries(params)) {
      urlObj.searchParams.set(k, v);
    }
    urlObj.searchParams.set('callback', cbName);

    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      try {
        delete (window as any)[cbName];
      } catch {
        (window as any)[cbName] = undefined;
      }
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Przekroczono czas oczekiwania na odpowiedź skryptu Google.'));
    }, timeoutMs);

    (window as any)[cbName] = (data: any) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(data);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Nie udało się połączyć ze skryptem Google Apps Script.'));
    };

    script.src = urlObj.toString();
    script.async = true;
    document.head.appendChild(script);
  });
}

/**
 * Queries backend (Google Apps Script `?action=onesignal_config`, built-in `/api/onesignal/config`, or proxy)
 * to check readiness & fetch public App ID. Never receives or handles the secret REST API Key.
 */
export async function fetchOneSignalBackendConfig(proxyUrl?: string): Promise<{
  configured: boolean;
  appId: string | null;
  mode: OneSignalBackendMode;
  message?: string;
}> {
  const cleanProxy = normalizeOneSignalProxyUrl(proxyUrl);

  // 1. Google Apps Script Web App mode (recommended for GitHub Pages — 0 extra accounts!)
  if (cleanProxy && isGoogleAppsScriptUrl(cleanProxy)) {
    const configUrl = `${cleanProxy}?action=onesignal_config`;
    try {
      const res = await fetch(configUrl, {
        method: 'GET',
        redirect: 'follow',
      });
      const text = await res.text();
      if (text.trim().startsWith('<')) {
        return {
          configured: false,
          appId: null,
          mode: 'none',
          message:
            'Skrypt Google zwrócił stronę logowania. W Apps Script kliknij „Wdróż → Zarządzaj wdrożeniami” i ustaw dostęp na „Każdy (Anyone)” oraz opublikuj „Nową wersję”.',
        };
      }
      const data = JSON.parse(text);
      if (data && data.configured && data.appId) {
        return {
          configured: true,
          appId: String(data.appId).trim(),
          mode: 'apps_script',
          message: data.message,
        };
      }
      return {
        configured: false,
        appId: data?.appId ? String(data.appId).trim() : null,
        mode: 'none',
        message:
          data?.message ||
          'Skrypt Google odpowiada, ale brakuje właściwości ONESIGNAL_APP_ID i ONESIGNAL_REST_API_KEY (Ustawienia projektu → Właściwości skryptu) lub nie wdrożono nowej wersji kodu.',
      };
    } catch {
      // Fallback to JSONP GET on mobile Safari/Chrome if redirect CORS failed
      try {
        const data = await jsonpGet(cleanProxy, { action: 'onesignal_config' });
        if (data && data.configured && data.appId) {
          return {
            configured: true,
            appId: String(data.appId).trim(),
            mode: 'apps_script',
            message: data.message,
          };
        }
        return {
          configured: false,
          appId: data?.appId ? String(data.appId).trim() : null,
          mode: 'none',
          message:
            data?.message ||
            'Zaktualizuj kod w Google Apps Script i dodaj właściwości ONESIGNAL_APP_ID oraz ONESIGNAL_REST_API_KEY.',
        };
      } catch (jsonpErr: any) {
        return {
          configured: false,
          appId: null,
          mode: 'none',
          message:
            jsonpErr?.message ||
            'Nie udało się połączyć z Google Apps Script. Sprawdź adres /exec oraz dostęp „Każdy (Anyone)”.',
        };
      }
    }
  }

  // 2. Custom HTTPS proxy or built-in Express server (`/api/onesignal/config`)
  const url = cleanProxy ? `${cleanProxy}/config` : '/api/onesignal/config';
  const mode: OneSignalBackendMode = cleanProxy ? 'proxy' : 'server';

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        configured: false,
        appId: null,
        mode: 'none',
        message: data?.message,
      };
    }
    const data = await res.json();
    if (data && data.configured && data.appId) {
      return {
        configured: true,
        appId: String(data.appId).trim(),
        mode,
      };
    }
    return {
      configured: false,
      appId: data?.appId ? String(data.appId).trim() : null,
      mode: 'none',
      message: data?.message,
    };
  } catch {
    return { configured: false, appId: null, mode: 'none' };
  }
}

/**
 * Posts a OneSignal action (`schedule` | `cancel` | `test`) to Google Apps Script, server, or proxy.
 * Uses `text/plain;charset=utf-8` for Google Apps Script so the browser skips CORS preflight!
 */
async function postOneSignalAction(
  action: 'schedule' | 'cancel' | 'test',
  payload: Record<string, unknown>,
  proxyUrl?: string,
  keepalive = false
): Promise<{ ok: boolean; status: number; data: any }> {
  const cleanProxy = normalizeOneSignalProxyUrl(proxyUrl);

  if (cleanProxy && isGoogleAppsScriptUrl(cleanProxy)) {
    const res = await fetch(cleanProxy, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      body: JSON.stringify({
        action: `onesignal_${action}`,
        ...payload,
      }),
      keepalive,
    });

    const text = await res.text().catch(() => '');
    if (text.trim().startsWith('<')) {
      return {
        ok: false,
        status: 403,
        data: {
          success: false,
          message:
            'Google Apps Script zwrócił stronę logowania. Upewnij się, że wdrożenie ma dostęp „Każdy (Anyone)” i zaakceptowano uprawnienia.',
        },
      };
    }
    let data: any = {};
    try {
      data = JSON.parse(text || '{}');
    } catch {
      data = { success: false, message: 'Nieprawidłowa odpowiedź z Google Apps Script.' };
    }
    return { ok: res.ok && Boolean(data?.success), status: res.status, data };
  }

  const url = cleanProxy ? `${cleanProxy}/${action}` : `/api/onesignal/${action}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/**
 * Dynamically injects OneSignal Web SDK v16 script tag once
 */
function loadOneSignalScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (sdkLoadPromise) return sdkLoadPromise;

  sdkLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${ONESIGNAL_SDK_URL}"]`);
    if (existing) {
      resolve();
      return;
    }

    window.OneSignalDeferred = window.OneSignalDeferred || [];
    const script = document.createElement('script');
    script.src = ONESIGNAL_SDK_URL;
    script.defer = true;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      sdkLoadPromise = null;
      reject(new Error('Nie udało się pobrać OneSignal SDK (sprawdź połączenie z internetem).'));
    };
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}

/**
 * Computes isolated Service Worker path & scope for both root (`/`) and GitHub Pages (`/przerwy/`)
 */
function getOneSignalWorkerConfig() {
  const pathname = window.location.pathname || '/';
  const basePath = pathname.endsWith('/') ? pathname : pathname.replace(/\/[^/]*$/, '/');
  const trimmedPrefix = basePath.replace(/^\/+/, '');
  return {
    serviceWorkerPath: `${trimmedPrefix}push/onesignal/OneSignalSDKWorker.js`,
    serviceWorkerParam: { scope: `${basePath}push/onesignal/app` },
  };
}

/**
 * Initializes OneSignal Web SDK v16 safely (idempotent)
 */
export async function initOneSignalSDK(appId: string): Promise<any> {
  if (typeof window === 'undefined') return null;
  const cleanAppId = (appId || '').trim();
  if (!cleanAppId || !UUID_OR_ID_REGEX.test(cleanAppId)) {
    throw new Error('Nieprawidłowy format OneSignal App ID.');
  }

  if (initializedAppId === cleanAppId && window.OneSignal && initPromise) {
    return initPromise;
  }

  await loadOneSignalScript();

  initPromise = new Promise((resolve, reject) => {
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (OneSignal: any) => {
      try {
        if (initializedAppId !== cleanAppId) {
          const workerCfg = getOneSignalWorkerConfig();
          await OneSignal.init({
            appId: cleanAppId,
            allowLocalhostAsSecureOrigin: true,
            serviceWorkerPath: workerCfg.serviceWorkerPath,
            serviceWorkerParam: workerCfg.serviceWorkerParam,
            notifyButton: { enable: false },
          });
          initializedAppId = cleanAppId;
        }
        resolve(OneSignal);
      } catch (err) {
        initPromise = null;
        reject(err);
      }
    });
  });

  return initPromise;
}

/**
 * Reads current OneSignal subscription status for this device
 */
export async function getOneSignalStatus(appId?: string, proxyUrl?: string): Promise<OneSignalStatus> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return {
      sdkLoaded: false,
      initialized: false,
      appId: null,
      backendConfigured: false,
      backendMode: 'none',
      permission: 'unsupported',
      optedIn: false,
      subscriptionId: null,
    };
  }

  const backend = await fetchOneSignalBackendConfig(proxyUrl);
  const effectiveAppId = (appId && appId.trim()) || backend.appId || null;

  if (!effectiveAppId) {
    return {
      sdkLoaded: false,
      initialized: false,
      appId: null,
      backendConfigured: backend.configured,
      backendMode: backend.mode,
      permission: Notification.permission,
      optedIn: false,
      subscriptionId: null,
      error: backend.message,
    };
  }

  try {
    const OneSignal = await initOneSignalSDK(effectiveAppId);
    const sub = OneSignal?.User?.PushSubscription;
    const subscriptionId = sub?.id ? String(sub.id) : null;
    const optedIn = Boolean(sub?.optedIn && subscriptionId);

    return {
      sdkLoaded: true,
      initialized: true,
      appId: effectiveAppId,
      backendConfigured: backend.configured,
      backendMode: backend.mode,
      permission: Notification.permission,
      optedIn,
      subscriptionId,
      error: !backend.configured ? backend.message : undefined,
    };
  } catch (err: any) {
    return {
      sdkLoaded: false,
      initialized: false,
      appId: effectiveAppId,
      backendConfigured: backend.configured,
      backendMode: backend.mode,
      permission: Notification.permission,
      optedIn: false,
      subscriptionId: null,
      error: err?.message || 'Błąd inicjalizacji OneSignal',
    };
  }
}

/**
 * Prompts user for browser notification permission and subscribes this device in OneSignal
 */
export async function subscribeOneSignalDevice(
  appId?: string,
  proxyUrl?: string,
  userName?: string
): Promise<{ success: boolean; subscriptionId: string | null; message: string; appId?: string }> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return {
      success: false,
      subscriptionId: null,
      message: 'Ta przeglądarka nie obsługuje powiadomień Web Push.',
    };
  }

  const backend = await fetchOneSignalBackendConfig(proxyUrl);
  const effectiveAppId = (appId && appId.trim()) || backend.appId;

  if (!effectiveAppId) {
    return {
      success: false,
      subscriptionId: null,
      message:
        backend.message ||
        'Brak OneSignal App ID. Wpisz App ID z OneSignal albo dodaj go we Właściwościach swojego skryptu Google Apps Script.',
    };
  }

  try {
    const OneSignal = await initOneSignalSDK(effectiveAppId);

    await OneSignal.Notifications.requestPermission();

    if (Notification.permission !== 'granted') {
      return {
        success: false,
        subscriptionId: null,
        message: 'Zezwolenie na powiadomienia zostało zablokowane w przeglądarce. Odblokuj powiadomienia w ustawieniach strony.',
      };
    }

    if (OneSignal.User?.PushSubscription?.optIn) {
      await OneSignal.User.PushSubscription.optIn();
    }

    if (userName && userName.trim() && OneSignal.User?.addTag) {
      try {
        OneSignal.User.addTag('user_name', userName.trim().slice(0, 40));
      } catch {}
    }

    // Wait briefly for OneSignal to assign PushSubscription.id (up to 4s)
    let subId: string | null = OneSignal.User?.PushSubscription?.id || null;
    for (let i = 0; i < 16 && !subId; i++) {
      await new Promise((r) => setTimeout(r, 250));
      subId = OneSignal.User?.PushSubscription?.id || null;
    }

    if (!subId) {
      return {
        success: false,
        subscriptionId: null,
        appId: effectiveAppId,
        message:
          'Zezwolono na powiadomienia, ale OneSignal nie zwrócił jeszcze ID urządzenia. Upewnij się, że w panelu OneSignal wpisałeś dokładnie aktualny adres strony jako Site URL.',
      };
    }

    return {
      success: true,
      subscriptionId: String(subId),
      appId: effectiveAppId,
      message: 'Urządzenie zostało pomyślnie zarejestrowane do prawdziwych powiadomień Push!',
    };
  } catch (err: any) {
    return {
      success: false,
      subscriptionId: null,
      message: `Błąd aktywacji OneSignal: ${err?.message || 'Nieznany błąd'}`,
    };
  }
}

function saveScheduledIds(ids: string[]) {
  try {
    if (ids.length > 0) {
      localStorage.setItem(SCHEDULED_IDS_KEY, JSON.stringify(ids));
    } else {
      localStorage.removeItem(SCHEDULED_IDS_KEY);
    }
  } catch {}
}

function loadScheduledIds(): string[] {
  try {
    const raw = localStorage.getItem(SCHEDULED_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Schedules warning and limit push notifications on OneSignal via Google Apps Script / server.
 * Automatically cancels any previously scheduled notifications first.
 */
export async function scheduleOneSignalBreakAlarms(params: {
  appId?: string;
  proxyUrl?: string;
  warningTimeMs: number;
  limitTimeMs: number;
  overtimeTimeMs?: number;
  sendStartPush?: boolean;
  startTimeLabel?: string;
  returnTimeLabel?: string;
  remainingMinutes?: number;
  warningMinutes: number;
  allowanceMinutes: number;
  userName?: string;
}): Promise<{ success: boolean; notificationIds: string[]; message: string }> {
  try {
    await cancelOneSignalBreakAlarms(params.proxyUrl);

    const status = await getOneSignalStatus(params.appId, params.proxyUrl);
    if (!status.backendConfigured || !status.optedIn || !status.subscriptionId) {
      return {
        success: false,
        notificationIds: [],
        message: 'OneSignal nie jest jeszcze aktywny na tym urządzeniu.',
      };
    }

    const now = Date.now();
    const appUrl = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;

    const { ok, data } = await postOneSignalAction(
      'schedule',
      {
        subscriptionId: status.subscriptionId,
        sendStartPush: params.sendStartPush !== false,
        startTimeLabel: params.startTimeLabel,
        returnTimeLabel: params.returnTimeLabel,
        remainingMinutes: params.remainingMinutes,
        warningTimeIso: params.warningTimeMs > now + 10_000 ? new Date(params.warningTimeMs).toISOString() : undefined,
        limitTimeIso: params.limitTimeMs > now + 5_000 ? new Date(params.limitTimeMs).toISOString() : undefined,
        overtimeTimeIso:
          params.overtimeTimeMs && params.overtimeTimeMs > now + 10_000
            ? new Date(params.overtimeTimeMs).toISOString()
            : undefined,
        warningMinutes: params.warningMinutes,
        allowanceMinutes: params.allowanceMinutes,
        userName: params.userName,
        appUrl,
      },
      params.proxyUrl,
      true
    );

    if (ok && Array.isArray(data?.notificationIds) && data.notificationIds.length > 0) {
      saveScheduledIds(data.notificationIds);
      return {
        success: true,
        notificationIds: data.notificationIds,
        message: `Zaplanowano ${data.notificationIds.length} powiadomienia Push w chmurze OneSignal.`,
      };
    }

    return {
      success: Boolean(ok),
      notificationIds: [],
      message: data?.message || 'Nie udało się zaplanować powiadomień OneSignal.',
    };
  } catch (err: any) {
    return {
      success: false,
      notificationIds: [],
      message: err?.message || 'Błąd sieci przy planowaniu OneSignal Push.',
    };
  }
}

/**
 * Closes any active silent "Przerwa w toku" start notification from the phone's notification tray.
 */
export async function clearOneSignalStartStatusNotification(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const reg of registrations) {
      if (typeof reg.getNotifications !== 'function') continue;
      const notifications = await reg.getNotifications();
      for (const n of notifications) {
        const tag = String(n.tag || '');
        const title = String(n.title || '');
        if (tag === 'przerwapro-status' || title.includes('Przerwa w toku')) {
          n.close();
        }
      }
    }
  } catch {
    // Ignore cleanup errors on restricted browsers
  }
}

/**
 * Cancels currently scheduled OneSignal push alarms (called on Stop or Undo Start).
 */
export async function cancelOneSignalBreakAlarms(proxyUrl?: string): Promise<void> {
  // Always dismiss the silent START notification from the phone tray on Stop/Undo
  void clearOneSignalStartStatusNotification();

  const ids = loadScheduledIds();
  if (ids.length === 0) return;

  saveScheduledIds([]);

  try {
    await postOneSignalAction('cancel', { notificationIds: ids }, proxyUrl, true);
  } catch (err) {
    console.warn('[OneSignal] Cancel alarms error:', err);
  }
}

/**
 * Sends a test push notification (optionally delayed by e.g. 5 seconds so user can minimize the app).
 */
export async function sendOneSignalTestPush(params: {
  appId?: string;
  proxyUrl?: string;
  delaySeconds?: number;
  userName?: string;
}): Promise<{ success: boolean; message: string }> {
  const status = await getOneSignalStatus(params.appId, params.proxyUrl);

  if (!status.backendConfigured) {
    return {
      success: false,
      message:
        status.error ||
        'Brak połączenia ze skryptem Google Apps Script. Zaktualizuj kod w Arkuszu Google, dodaj właściwości ONESIGNAL_APP_ID oraz ONESIGNAL_REST_API_KEY i opublikuj Nową wersję.',
    };
  }

  if (!status.optedIn || !status.subscriptionId) {
    return {
      success: false,
      message: 'Najpierw kliknij „Włącz Push na telefonie”, aby zarejestrować urządzenie.',
    };
  }

  try {
    const appUrl = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;

    const { ok, status: httpStatus, data } = await postOneSignalAction(
      'test',
      {
        subscriptionId: status.subscriptionId,
        delaySeconds: params.delaySeconds ?? 5,
        userName: params.userName,
        appUrl,
      },
      params.proxyUrl,
      false
    );

    if (ok && data?.success) {
      return {
        success: true,
        message: data.message || 'Wysłano testowe powiadomienie Push!',
      };
    }

    return {
      success: false,
      message: data?.message || `Błąd wysyłki Push (HTTP ${httpStatus}).`,
    };
  } catch (err: any) {
    return {
      success: false,
      message: `Błąd wysyłania testu Push: ${err?.message || 'Brak połączenia'}`,
    };
  }
}
