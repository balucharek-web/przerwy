/**
 * MacroDroid Webhook Service for PrzerwaPro
 *
 * Allows any user on a work Android phone (with Play Store access to free MacroDroid)
 * to trigger native Android countdown timers, lock-screen chronometers, wake screen,
 * and separate custom MP3 sounds for 3-min warning vs 0-min limit — with zero APK install!
 */

export function normalizeMacroDroidUrl(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

/**
 * Automatically derives a STOP webhook URL from the START URL if the user didn't paste a separate STOP URL.
 * Example:
 *  https://trigger.macrodroid.com/abc-123/start          -> https://trigger.macrodroid.com/abc-123/stop
 *  https://trigger.macrodroid.com/abc-123/przerwa_start  -> https://trigger.macrodroid.com/abc-123/przerwa_stop
 *  https://trigger.macrodroid.com/abc-123/przerwa        -> https://trigger.macrodroid.com/abc-123/przerwa (called with ?action=stop)
 */
export function resolveMacroDroidStopUrl(startUrl?: string, explicitStopUrl?: string): string {
  const cleanExplicit = normalizeMacroDroidUrl(explicitStopUrl);
  if (cleanExplicit) return cleanExplicit;

  const cleanStart = normalizeMacroDroidUrl(startUrl);
  if (!cleanStart) return '';

  if (/([/_-])start$/i.test(cleanStart)) {
    return cleanStart.replace(/([/_-])start$/i, '$1stop');
  }
  return cleanStart;
}

async function fireWebhookGet(baseUrl: string, params: Record<string, string | number>): Promise<boolean> {
  const cleanBase = normalizeMacroDroidUrl(baseUrl);
  if (!cleanBase) return false;

  const urlObj = new URL(cleanBase);
  for (const [key, value] of Object.entries(params)) {
    urlObj.searchParams.set(key, String(value));
  }

  try {
    // Use no-cors GET so MacroDroid webhook always fires cleanly from GitHub Pages without CORS preflight
    await fetch(urlObj.toString(), {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      keepalive: true,
    });
    return true;
  } catch {
    // Image beacon fallback for strict mobile webviews
    try {
      const img = new Image();
      img.src = urlObj.toString();
      return true;
    } catch {
      return false;
    }
  }
}

export interface MacroDroidStartParams {
  startUrl?: string;
  remainingSeconds: number;
  warningMinutes: number;
  returnTimeLabel: string;
  userName?: string;
}

export async function triggerMacroDroidStart(params: MacroDroidStartParams): Promise<boolean> {
  const cleanUrl = normalizeMacroDroidUrl(params.startUrl);
  if (!cleanUrl) return false;

  const totalSec = Math.max(1, Math.round(params.remainingSeconds));
  const totalMin = Math.max(1, Math.ceil(totalSec / 60));
  const warnMin = Math.max(1, Math.round(params.warningMinutes || 3));
  const warnSecFromEnd = warnMin * 60;
  const warningSeconds = Math.max(0, totalSec - warnSecFromEnd);
  const finalDelaySeconds = Math.max(1, Math.min(totalSec, warnSecFromEnd));

  return fireWebhookGet(cleanUrl, {
    action: 'start',
    seconds: totalSec,
    minutes: totalMin,
    warningMinutes: warnMin,
    warningSeconds,
    finalDelaySeconds,
    returnTime: params.returnTimeLabel,
    userName: (params.userName || 'Pracownik').slice(0, 40),
  });
}

export async function triggerMacroDroidStop(params: {
  startUrl?: string;
  stopUrl?: string;
  userName?: string;
}): Promise<boolean> {
  const targetStopUrl = resolveMacroDroidStopUrl(params.startUrl, params.stopUrl);
  if (!targetStopUrl) return false;

  return fireWebhookGet(targetStopUrl, {
    action: 'stop',
    userName: (params.userName || 'Pracownik').slice(0, 40),
  });
}

export async function testMacroDroidWebhook(params: {
  type: 'start' | 'stop';
  startUrl?: string;
  stopUrl?: string;
  userName?: string;
}): Promise<{ success: boolean; message: string }> {
  const cleanStart = normalizeMacroDroidUrl(params.startUrl);
  if (!cleanStart) {
    return {
      success: false,
      message: 'Wklej najpierw poprawny link Webhook z MacroDroid (zaczynający się od https://trigger.macrodroid.com/...).',
    };
  }

  if (params.type === 'start') {
    const now = new Date(Date.now() + 15_000);
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const returnTime = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    const ok = await fireWebhookGet(cleanStart, {
      action: 'start',
      seconds: 15,
      minutes: 1,
      warningMinutes: 0,
      warningSeconds: 10,
      finalDelaySeconds: 5,
      returnTime,
      userName: (params.userName || 'Pracownik').slice(0, 40),
      test: 1,
    });
    return ok
      ? {
          success: true,
          message: 'Wysłano sygnał START (test 15s: ostrzeżenie za 10s, koniec za 15s) do MacroDroid!',
        }
      : {
          success: false,
          message: 'Nie udało się wysłać zapytania do MacroDroid. Sprawdź połączenie z internetem.',
        };
  } else {
    const targetStop = resolveMacroDroidStopUrl(cleanStart, params.stopUrl);
    const ok = await fireWebhookGet(targetStop, {
      action: 'stop',
      userName: (params.userName || 'Pracownik').slice(0, 40),
      test: 1,
    });
    return ok
      ? {
          success: true,
          message: `Wysłano sygnał STOP do MacroDroid (${targetStop.split('/').slice(-1)[0] || 'stop'})!`,
        }
      : {
          success: false,
          message: 'Nie udało się wysłać sygnału STOP do MacroDroid.',
        };
  }
}
