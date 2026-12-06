/**
 * Natywne alarmy Androida (Capacitor Local Notifications).
 *
 * Działają tylko w aplikacji zainstalowanej jako APK. W przeglądarce / PWA
 * wszystkie funkcje są bezpieczne i nic nie robią (isNativeApp() === false),
 * a przerwa nadal korzysta z dotychczasowych mechanizmów webowych.
 *
 * Alarmy planuje system Androida (AlarmManager), więc dzwonią nawet gdy
 * aplikacja jest zminimalizowana, zamknięta albo telefon jest zablokowany.
 */

import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

const WARNING_CHANNEL_ID = 'break-warning-v1';
const LIMIT_CHANNEL_ID = 'break-limit-v1';
const WARNING_NOTIFICATION_ID = 7101;
const LIMIT_NOTIFICATION_ID = 7102;

let channelsReady: Promise<void> | null = null;
let nativeAlarmsScheduled = false;

/**
 * Czy system Androida ma w tej chwili zaplanowane alarmy tej przerwy.
 * Gdy tak, aplikacja nie odtwarza własnego dźwięku, żeby alarm nie grał podwójnie.
 */
export function areNativeAlarmsScheduled(): boolean {
  return nativeAlarmsScheduled;
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Kanały powiadomień Androida 8+. Dźwięk kanału można zmienić dopiero po
 * odinstalowaniu aplikacji, dlatego ID mają sufiks wersji (-v1).
 */
function ensureChannels(): Promise<void> {
  if (!channelsReady) {
    channelsReady = (async () => {
      await LocalNotifications.createChannel({
        id: WARNING_CHANNEL_ID,
        name: 'Ostrzeżenie o końcu przerwy',
        description: 'Krótki dźwięk na kilka minut przed końcem limitu przerwy',
        importance: 5,
        visibility: 1,
        vibration: true,
        sound: 'break_warning.wav',
        lights: true,
        lightColor: '#F59E0B',
      });
      await LocalNotifications.createChannel({
        id: LIMIT_CHANNEL_ID,
        name: 'Koniec limitu przerwy',
        description: 'Głośny alarm w chwili wyczerpania limitu przerwy',
        importance: 5,
        visibility: 1,
        vibration: true,
        sound: 'break_limit.wav',
        lights: true,
        lightColor: '#EF4444',
      });
    })().catch((err) => {
      channelsReady = null;
      throw err;
    });
  }
  return channelsReady;
}

/**
 * Po ponownym uruchomieniu aplikacji sprawdza, czy system nadal ma zaplanowane
 * alarmy (przeżywają restart aplikacji i telefonu), i ustawia flagę zgodnie z tym.
 */
export async function restoreNativeAlarmState(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const pending = await LocalNotifications.getPending();
    nativeAlarmsScheduled = pending.notifications.some(
      (n) => n.id === WARNING_NOTIFICATION_ID || n.id === LIMIT_NOTIFICATION_ID
    );
  } catch {
    nativeAlarmsScheduled = false;
  }
}

export interface NativeAlarmPermissions {
  notifications: boolean;
  exactAlarms: boolean;
}

/**
 * Sprawdza (bez pytania) aktualny stan uprawnień.
 */
export async function checkNativeAlarmPermissions(): Promise<NativeAlarmPermissions> {
  if (!isNativeApp()) return { notifications: false, exactAlarms: false };
  try {
    const display = await LocalNotifications.checkPermissions();
    let exact = true;
    try {
      const res = await LocalNotifications.checkExactNotificationSetting();
      exact = res.exact_alarm === 'granted';
    } catch {
      // Android < 12 - dokładne alarmy nie wymagają zgody
    }
    return { notifications: display.display === 'granted', exactAlarms: exact };
  } catch {
    return { notifications: false, exactAlarms: false };
  }
}

/**
 * Prosi o zgodę na powiadomienia (Android 13+). Zgoda na dokładne alarmy
 * (Android 12+) jest żądana przez system przy pierwszym planowaniu alarmu
 * i otwiera ekran "Alarmy i przypomnienia" w ustawieniach.
 */
export async function requestNativeAlarmPermissions(): Promise<NativeAlarmPermissions> {
  if (!isNativeApp()) return { notifications: false, exactAlarms: false };
  try {
    const res = await LocalNotifications.requestPermissions();
    if (res.display === 'granted') {
      await ensureChannels();
    }
  } catch (err) {
    console.warn('[NativeAlarms] Nie udało się poprosić o uprawnienia:', err);
  }
  return checkNativeAlarmPermissions();
}

/**
 * Otwiera ustawienia Androida, w których użytkownik może włączyć dokładne alarmy.
 */
export async function openExactAlarmSettings(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const res = await LocalNotifications.changeExactNotificationSetting();
    return res.exact_alarm === 'granted';
  } catch {
    return false;
  }
}

export interface NativeAlarmParams {
  warningTimeMs: number;
  limitTimeMs: number;
  warningMinutes: number;
  allowanceMinutes: number;
}

/**
 * Planuje dwa alarmy systemowe: ostrzeżenie i koniec limitu.
 * Poprzednie alarmy tej przerwy są najpierw anulowane.
 */
export function scheduleNativeAlarms(params: NativeAlarmParams): Promise<void> {
  return enqueue(() => scheduleNativeAlarmsNow(params));
}

/**
 * Anuluje zaplanowane alarmy i usuwa już wyświetlone powiadomienia alarmu.
 */
export function cancelNativeAlarms(): Promise<void> {
  // Flaga spada od razu, żeby aplikacja nie uznała alarmów za aktywne po Stop.
  nativeAlarmsScheduled = false;
  return enqueue(cancelNativeAlarmsNow);
}

// Operacje na alarmach wykonujemy po kolei, żeby szybkie Start -> Stop
// nie zostawiło "osieroconego" alarmu (anulowanie przed zakończeniem planowania).
let alarmQueue: Promise<void> = Promise.resolve();
function enqueue(task: () => Promise<void>): Promise<void> {
  alarmQueue = alarmQueue.then(task, task);
  return alarmQueue;
}

async function scheduleNativeAlarmsNow(params: NativeAlarmParams): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await ensureChannels();
    await LocalNotifications.cancel({
      notifications: [{ id: WARNING_NOTIFICATION_ID }, { id: LIMIT_NOTIFICATION_ID }],
    });

    const now = Date.now();
    const notifications = [];

    // Ostrzeżenie planujemy tylko, gdy jest jeszcze w przyszłości i różni się od limitu.
    if (params.warningTimeMs > now + 500 && params.warningTimeMs < params.limitTimeMs) {
      notifications.push({
        id: WARNING_NOTIFICATION_ID,
        title: '⚠️ Zbliża się koniec przerwy!',
        body: `Zostały ${params.warningMinutes} min z limitu (${params.allowanceMinutes} min). Czas wracać!`,
        channelId: WARNING_CHANNEL_ID,
        schedule: { at: new Date(params.warningTimeMs), allowWhileIdle: true },
        autoCancel: true,
        extra: { kind: 'warning' },
      });
    }

    if (params.limitTimeMs > now + 500) {
      notifications.push({
        id: LIMIT_NOTIFICATION_ID,
        title: '⏰ Limit przerwy wykorzystany!',
        body: `Twój limit ${params.allowanceMinutes} minut na dzisiaj właśnie się skończył. Wracaj do pracy!`,
        channelId: LIMIT_CHANNEL_ID,
        schedule: { at: new Date(params.limitTimeMs), allowWhileIdle: true },
        autoCancel: true,
        extra: { kind: 'limit' },
      });
    }

    if (notifications.length > 0) {
      const result = await LocalNotifications.schedule({ notifications });
      if (result.warning) {
        console.warn('[NativeAlarms] Alarm zaplanowany z ostrzeżeniem:', result.warning);
      }
      const perm = await LocalNotifications.checkPermissions();
      nativeAlarmsScheduled = perm.display === 'granted';
    }
  } catch (err) {
    nativeAlarmsScheduled = false;
    console.warn('[NativeAlarms] Nie udało się zaplanować alarmów:', err);
  }
}

async function cancelNativeAlarmsNow(): Promise<void> {
  if (!isNativeApp()) return;
  nativeAlarmsScheduled = false;
  try {
    const ids = [{ id: WARNING_NOTIFICATION_ID }, { id: LIMIT_NOTIFICATION_ID }];
    await LocalNotifications.cancel({ notifications: ids });
    await LocalNotifications.removeDeliveredNotifications({
      notifications: ids as any,
    });
  } catch (err) {
    console.warn('[NativeAlarms] Nie udało się anulować alarmów:', err);
  }
}
