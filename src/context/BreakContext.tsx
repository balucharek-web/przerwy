import React, { createContext, useContext, useEffect, useRef, useState, useMemo } from 'react';
import { AlarmSoundPreset, BreakRecord, UserSettings, WebhookLog, DayBreakSummary } from '../types';
import { getDayKey } from '../utils/dateUtils';
import { 
  playWarningAlarm, 
  playLimitReachedAlarm, 
  playToggleFeedback, 
  startBackgroundKeepAlive,
  stopBackgroundKeepAlive
} from '../utils/audioAlert';
import { sendGoogleChatWebhook, flushOfflineWebhookQueue } from '../utils/googleChatService';
import { 
  clearSystemNotificationBar, 
  getControlChannel, 
  cancelServiceWorkerAlarms
} from '../utils/notificationControl';
import {
  triggerHaptic,
  triggerSystemVibration,
  setVibrationIntensity,
  getButtonPattern,
  getTickPattern,
  getWarningPattern,
  getLimitReachedPattern,
  triggerScreenLockConfirmation,
  triggerCountdownTick,
  triggerWarningVibration,
  triggerLimitReachedVibration,
  isVibrationSupported,
  isScreenLockedOrHidden,
} from '../utils/vibrationService';
import { requestScreenWakeLock, releaseScreenWakeLock } from '../utils/wakeLockService';
import {
  backupToIndexedDB,
  restoreFromIndexedDB,
  ensurePersistentStorage,
} from '../utils/persistenceService';
import { User } from 'firebase/auth';
import { initAuth, googleSignIn, logout as authLogout, getAccessToken, getAuthErrorDescription } from '../utils/googleAuth';
import { saveBackupToGoogleDrive, loadBackupFromGoogleDrive } from '../utils/googleDriveSync';
import { addBreakToAndroidCalendar, exportBreaksToICSFile } from '../utils/calendarService';
import {
  saveBreakToGoogleSheets,
  fetchBreaksFromGoogleSheets,
  testGoogleSheetsConnection,
} from '../utils/googleSheetsSync';
import {
  OneSignalStatus,
  getOneSignalStatus,
  subscribeOneSignalDevice,
  scheduleOneSignalBreakAlarms,
  cancelOneSignalBreakAlarms,
  sendOneSignalTestPush,
  normalizeOneSignalProxyUrl,
} from '../utils/oneSignalService';
import {
  startLockScreenMediaPlayer,
  syncLockScreenMediaPlayer,
  stopLockScreenMediaPlayer,
} from '../utils/lockScreenPlayerService';

interface BreakContextType {
  settings: UserSettings;
  updateSettings: (newSettings: Partial<UserSettings>) => void;
  breaks: BreakRecord[];
  activeBreak: BreakRecord | null;
  currentBreakSeconds: number;
  todaySummary: DayBreakSummary;
  webhookLogs: WebhookLog[];
  startBreak: (note?: string) => Promise<void>;
  stopBreak: (note?: string, subtractMinutes?: number) => Promise<void>;
  deleteBreak: (id: string) => void;
  updateBreak: (id: string, updates: Partial<BreakRecord>) => void;
  addManualBreak: (record: { startTime: string; endTime: string; note?: string }) => void;
  clearTodayBreaks: () => void;
  clearAllHistory: () => void;
  testWebhook: () => Promise<WebhookLog>;
  testSoundAlarm: (type: 'warning' | 'final', volume?: number, preset?: AlarmSoundPreset) => void;
  testVibration: (type?: 'tick' | 'warning' | 'lock' | 'strong') => boolean;
  lastWebhookStatus: { status: 'idle' | 'sending' | 'success' | 'error'; message: string };
  exportDataJSON: () => string;
  importDataJSON: (jsonStr: string) => boolean;
  fastForwardSeconds: (seconds: number) => void;
  jumpToAlarmTest: (mode: 'warning' | 'limit') => void;
  undoState: { type: 'start' | 'stop'; label: string; timestamp: number; payload?: any } | null;
  undoLastAction: () => void;
  dismissUndo: () => void;
  powerOffWarning: { breakId: string; elapsedMinutes: number; startTime: string } | null;
  resolvePowerOffBreak: (resolution: 'cap_allowance' | 'keep_running' | 'discard') => void;
  googleUser: User | null;
  isGoogleSyncing: boolean;
  lastGoogleSyncTime: string | null;
  authError: string | null;
  clearAuthError: () => void;
  signInGoogle: () => Promise<boolean>;
  signOutGoogle: () => Promise<void>;
  manualGoogleSync: () => Promise<boolean>;
  addBreakToCalendar: (b: BreakRecord) => void;
  exportDayToICS: (dayKey?: string) => void;
  retryLastWebhook: () => Promise<WebhookLog>;
  isSheetsSyncing: boolean;
  lastSheetsSyncTime: string | null;
  sheetsSyncStatus: { status: 'idle' | 'syncing' | 'success' | 'error'; message: string };
  syncFromGoogleSheets: (manual?: boolean) => Promise<boolean>;
  testGoogleSheets: (customUrl?: string) => Promise<{ success: boolean; message: string; spreadsheetTitle?: string; correctedUrl?: string }>;
  oneSignalStatus: OneSignalStatus;
  isOneSignalBusy: boolean;
  refreshOneSignalStatus: (customAppId?: string, customProxyUrl?: string) => Promise<OneSignalStatus>;
  enableOneSignalPush: (customAppId?: string, customProxyUrl?: string) => Promise<{ success: boolean; message: string }>;
  sendTestOneSignalPush: (delaySeconds?: number, customAppId?: string, customProxyUrl?: string) => Promise<{ success: boolean; message: string }>;
}

import { updateAppBadge, clearAppBadge } from '../utils/badgeService';

export const TEAM_SHARED_WEBHOOK = 'https://chat.googleapis.com/v1/spaces/AAAA94ZyILs/messages?key=AIzaSyDdI0hCZtE6vySjMm-WEfRq3CPzqKqqsHI&token=aoQFsSDKoYcofsyF4Cd1cynnTkNShzZDilpkNcJ4j2c';
export const DEFAULT_TEAM_SHEETS_URL = 'https://script.google.com/macros/s/AKfycbwEAOCy47yKJJnN5SZyvm1-0yACRCUxM3ki1Y1vhft7RTC5KRaU3vzD5WyxqYioliI/exec';
export const DEFAULT_ONESIGNAL_APP_ID = '53e82a33-35fb-4447-80e9-dda998998b09';

const DEFAULT_SETTINGS: UserSettings = {
  dailyAllowanceMinutes: 30,
  warningMinutesBeforeEnd: 3,
  resetHour: '00:00',
  googleChatWebhookUrl: TEAM_SHARED_WEBHOOK,
  googleChatUserName: 'Pracownik',
  soundAlertsEnabled: true,
  alarmVolume: 80,
  alarmSoundPreset: 'classic',
  browserNotificationsEnabled: false,
  vibrateEnabled: true,
  vibrationIntensity: 'turbo',
  countdownVibrationEnabled: true,
  vibrateOnlyWhenScreenLocked: true,
  countdownVibrationIntervalMinutes: 1,
  simpleChatMessages: true,
  startMessageText: 'start',
  stopMessageText: 'stop',
  notificationBarControlsEnabled: false,
  notificationBarOnlyDuringBreak: true,
  includeNameInSimpleMessage: true,
  keepScreenAwakeDuringBreak: false,
  pocketLockEnabled: false,
  appBadgeEnabled: true,
  googleSheetsUrl: DEFAULT_TEAM_SHEETS_URL,
  oneSignalEnabled: true,
  oneSignalAppId: DEFAULT_ONESIGNAL_APP_ID,
  oneSignalProxyUrl: '',
  lockScreenPlayerEnabled: true,
};

const BreakContext = createContext<BreakContextType | undefined>(undefined);

const SETTINGS_STORAGE_KEY = 'przerwapro_settings';
const RECORDS_STORAGE_KEY = 'przerwapro_records';
const ACTIVE_BREAK_KEY = 'przerwapro_active_break';
const WEBHOOK_LOGS_KEY = 'przerwapro_webhook_logs';

export const BreakProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Settings state (automatically migrates existing installs to default team Apps Script & OneSignal App ID)
  const [settings, setSettings] = useState<UserSettings>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!parsed.googleChatWebhookUrl) {
          parsed.googleChatWebhookUrl = TEAM_SHARED_WEBHOOK;
          parsed.includeNameInSimpleMessage = true;
        }
        if (!parsed.googleSheetsUrl) {
          parsed.googleSheetsUrl = DEFAULT_TEAM_SHEETS_URL;
        }
        if (!parsed.oneSignalAppId) {
          parsed.oneSignalAppId = DEFAULT_ONESIGNAL_APP_ID;
        }
        if (parsed.oneSignalEnabled === undefined) {
          parsed.oneSignalEnabled = true;
        }
        if (parsed.lockScreenPlayerEnabled === undefined) {
          parsed.lockScreenPlayerEnabled = true;
        }
        // Disable legacy fake local notification bar & local browser notification imitations
        parsed.notificationBarControlsEnabled = false;
        parsed.browserNotificationsEnabled = false;
        return { ...DEFAULT_SETTINGS, ...parsed };
      }
      return DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  // History break records (with auto-deduplication to self-heal any previous duplicate entries)
  const [breaks, setBreaks] = useState<BreakRecord[]>(() => {
    try {
      const saved = localStorage.getItem(RECORDS_STORAGE_KEY);
      const parsed: BreakRecord[] = saved ? JSON.parse(saved) : [];
      // Clean up any exact duplicate records (same id or same startTime and endTime)
      return parsed.filter(
        (b, idx, arr) => arr.findIndex((x) => x.id === b.id || (x.startTime === b.startTime && x.endTime === b.endTime)) === idx
      );
    } catch {
      return [];
    }
  });

  // Currently ongoing active break
  const [activeBreak, setActiveBreak] = useState<BreakRecord | null>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_BREAK_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Webhook event logs
  const [webhookLogs, setWebhookLogs] = useState<WebhookLog[]>(() => {
    try {
      const saved = localStorage.getItem(WEBHOOK_LOGS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [lastWebhookStatus, setLastWebhookStatus] = useState<{
    status: 'idle' | 'sending' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  // Running second counter for active break
  const [currentBreakSeconds, setCurrentBreakSeconds] = useState<number>(0);

  // Google Account & Google Drive AppData Sync state
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [isGoogleSyncing, setIsGoogleSyncing] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lastGoogleSyncTime, setLastGoogleSyncTime] = useState<string | null>(() => {
    return localStorage.getItem('przerwapro_last_google_sync');
  });

  // Google Sheets (Sector Shared Database) state
  const [isSheetsSyncing, setIsSheetsSyncing] = useState<boolean>(false);
  const [lastSheetsSyncTime, setLastSheetsSyncTime] = useState<string | null>(() => {
    return localStorage.getItem('przerwapro_last_sheets_sync');
  });
  const [sheetsSyncStatus, setSheetsSyncStatus] = useState<{
    status: 'idle' | 'syncing' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  // OneSignal Web Push state
  const [oneSignalStatus, setOneSignalStatus] = useState<OneSignalStatus>({
    sdkLoaded: false,
    initialized: false,
    appId: null,
    backendConfigured: false,
    backendMode: 'none',
    permission: typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
    optedIn: false,
    subscriptionId: null,
  });
  const [isOneSignalBusy, setIsOneSignalBusy] = useState(false);

  // Undo state for accidental Start / Stop clicks
  const [undoState, setUndoState] = useState<{
    type: 'start' | 'stop';
    label: string;
    timestamp: number;
    payload?: any;
  } | null>(null);
  const undoTimeoutRef = useRef<any>(null);
  const isStartingRef = useRef<boolean>(false);
  const isStoppingRef = useRef<boolean>(false);

  // Power-off / Crash detection for active break upon app launch
  const [powerOffWarning, setPowerOffWarning] = useState<{
    breakId: string;
    elapsedMinutes: number;
    startTime: string;
  } | null>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_BREAK_KEY);
      if (!saved) return null;
      const b: BreakRecord = JSON.parse(saved);
      if (!b || !b.startTime) return null;
      const elapsed = Math.floor((Date.now() - new Date(b.startTime).getTime()) / 1000);
      // If active break has been running for > 50 minutes upon startup (typical after power off / reboot)
      if (elapsed > 50 * 60) {
        return {
          breakId: b.id,
          elapsedMinutes: Math.floor(elapsed / 60),
          startTime: b.startTime,
        };
      }
      return null;
    } catch {
      return null;
    }
  });

  const resolvePowerOffBreak = (resolution: 'cap_allowance' | 'keep_running' | 'discard') => {
    if (!activeBreak) {
      setPowerOffWarning(null);
      return;
    }

    if (resolution === 'cap_allowance') {
      const start = new Date(activeBreak.startTime);
      const end = new Date(start.getTime() + settings.dailyAllowanceMinutes * 60 * 1000);
      const finishedBreak: BreakRecord = {
        ...activeBreak,
        endTime: end.toISOString(),
        durationSeconds: settings.dailyAllowanceMinutes * 60,
        note: activeBreak.note ? `${activeBreak.note} (Skorygowano po restarcie)` : 'Skorygowano po restarcie telefonu',
      };
      setBreaks((prev) => [finishedBreak, ...prev.filter((b) => b.id !== finishedBreak.id)]);
      setActiveBreak(null);
      clearSystemNotificationBar();
      stopBackgroundKeepAlive();
      stopLockScreenMediaPlayer();
      cancelServiceWorkerAlarms();
      cancelOneSignalBreakAlarms(settings.oneSignalProxyUrl || settings.googleSheetsUrl);
    } else if (resolution === 'discard') {
      setActiveBreak(null);
      clearSystemNotificationBar();
      stopBackgroundKeepAlive();
      stopLockScreenMediaPlayer();
      cancelServiceWorkerAlarms();
      cancelOneSignalBreakAlarms(settings.oneSignalProxyUrl || settings.googleSheetsUrl);
    }
    setPowerOffWarning(null);
  };

  // Auto-flush offline webhook queue when connection is restored or app returns to foreground
  useEffect(() => {
    const handleOnline = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const delivered = await flushOfflineWebhookQueue();
      if (delivered > 0) {
        setLastWebhookStatus({
          status: 'success',
          message: `✅ Dosłano ${delivered} zaległą wiadomość na Google Chat po powrocie do sieci!`,
        });
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleOnline();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    handleOnline();

    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Flags to avoid multiple alarms in the same break session
  const warningAlarmFiredRef = useRef<boolean>(false);
  const limitAlarmFiredRef = useRef<boolean>(false);
  const lastVibratedMinuteRef = useRef<number>(-1);

  // Save settings with dual-layer persistence (LocalStorage + IndexedDB)
  const updateSettings = (newSettings: Partial<UserSettings>) => {
    setSettings((prev) => {
      const updated = { ...prev, ...newSettings };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      backupToIndexedDB('settings', updated);
      return updated;
    });
    if (newSettings.vibrationIntensity) {
      setVibrationIntensity(newSettings.vibrationIntensity);
    }
    if (newSettings.lockScreenPlayerEnabled === false) {
      stopLockScreenMediaPlayer();
    } else if (newSettings.lockScreenPlayerEnabled === true && activeBreak) {
      const startMs = new Date(activeBreak.startTime).getTime();
      const elapsedSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
      const allowanceSec = (newSettings.dailyAllowanceMinutes ?? settings.dailyAllowanceMinutes) * 60;
      const totalRemainingAtStart = Math.max(0, allowanceSec - todayCompletedSeconds);
      const returnDate = new Date(startMs + totalRemainingAtStart * 1000);
      const pad2 = (n: number) => String(n).padStart(2, '0');
      const returnTimeLabel = `${pad2(returnDate.getHours())}:${pad2(returnDate.getMinutes())}`;
      startLockScreenMediaPlayer({
        durationSeconds: totalRemainingAtStart > 0 ? totalRemainingAtStart : allowanceSec,
        elapsedSeconds: elapsedSec,
        startTimestampMs: startMs,
        returnTimeLabel,
        isOverLimit: totalRemainingAtStart <= 0 || elapsedSec >= totalRemainingAtStart,
      });
    }
  };

  // Sync vibration intensity with vibration service
  useEffect(() => {
    setVibrationIntensity(settings.vibrationIntensity || 'turbo');
  }, [settings.vibrationIntensity]);

  // Save breaks with dual-layer persistence (LocalStorage + IndexedDB + Google Drive)
  useEffect(() => {
    try {
      localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(breaks));
    } catch {}
    if (breaks.length > 0) {
      backupToIndexedDB('breaks', breaks);
    }
  }, [breaks]);

  // Automatic Google Auth listener & cloud recovery
  useEffect(() => {
    const unsubscribe = initAuth(
      async (user, token) => {
        setGoogleUser(user);
        console.log('✅ Zalogowano przez konto Google:', user.displayName || user.email);

        // Auto-fill user name if still default
        if (settings.googleChatUserName === 'Pracownik' && user.displayName) {
          const firstName = user.displayName.split(' ')[0] || user.displayName;
          updateSettings({ googleChatUserName: firstName });
        }

        // Try downloading cloud backup if local records are empty or user just signed in
        try {
          setIsGoogleSyncing(true);
          const cloudData = await loadBackupFromGoogleDrive();
          if (cloudData) {
            console.log('☁️ Znaleziono kopię zapasową w chmurze Dysku Google z dnia:', cloudData.updatedAt);
            if (breaks.length === 0 && cloudData.breaks && cloudData.breaks.length > 0) {
              setBreaks(cloudData.breaks);
              try {
                localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(cloudData.breaks));
              } catch {}
            }
            if (cloudData.settings) {
              setSettings((prev) => {
                const merged = { ...prev, ...cloudData.settings };
                try {
                  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
                } catch {}
                return merged;
              });
            }
            const syncTime = new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
            setLastGoogleSyncTime(syncTime);
            localStorage.setItem('przerwapro_last_google_sync', syncTime);
          } else {
            // First time: upload current local data as initial backup
            await saveBackupToGoogleDrive(settings, breaks);
            const syncTime = new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
            setLastGoogleSyncTime(syncTime);
            localStorage.setItem('przerwapro_last_google_sync', syncTime);
          }
        } catch (err) {
          console.warn('Google Drive auto-sync error:', err);
        } finally {
          setIsGoogleSyncing(false);
        }
      },
      () => {
        setGoogleUser(null);
      }
    );

    return () => {
      unsubscribe();
    };
  }, []);

  const manualGoogleSync = async (): Promise<boolean> => {
    setIsGoogleSyncing(true);
    try {
      const success = await saveBackupToGoogleDrive(settings, breaks);
      if (success) {
        const syncTime = new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
        setLastGoogleSyncTime(syncTime);
        localStorage.setItem('przerwapro_last_google_sync', syncTime);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setIsGoogleSyncing(false);
    }
  };

  const clearAuthError = () => {
    setAuthError(null);
  };

  const signInGoogle = async (): Promise<boolean> => {
    setAuthError(null);
    try {
      setIsGoogleSyncing(true);
      const res = await googleSignIn();
      if (res) {
        setGoogleUser(res.user);
        if (settings.googleChatUserName === 'Pracownik' && res.user.displayName) {
          const firstName = res.user.displayName.split(' ')[0] || res.user.displayName;
          updateSettings({ googleChatUserName: firstName });
        }
        // Restore from Drive if available, else backup
        const cloudData = await loadBackupFromGoogleDrive();
        if (cloudData) {
          if (cloudData.breaks && cloudData.breaks.length > 0) {
            setBreaks(cloudData.breaks);
            try {
              localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(cloudData.breaks));
            } catch {}
          }
          if (cloudData.settings) {
            setSettings((prev) => {
              const merged = { ...prev, ...cloudData.settings };
              try {
                localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
              } catch {}
              return merged;
            });
          }
        } else {
          await saveBackupToGoogleDrive(settings, breaks);
        }
        const syncTime = new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
        setLastGoogleSyncTime(syncTime);
        localStorage.setItem('przerwapro_last_google_sync', syncTime);
        return true;
      }
      return false;
    } catch (err: any) {
      console.error('Google Sign-in failed:', err);
      const desc = getAuthErrorDescription(err);
      setAuthError(desc);
      return false;
    } finally {
      setIsGoogleSyncing(false);
    }
  };

  const signOutGoogle = async () => {
    await authLogout();
    setGoogleUser(null);
    setAuthError(null);
  };

  // Cross-tab synchronization and IndexedDB auto-recovery
  useEffect(() => {
    ensurePersistentStorage();

    // 1. Recover from IndexedDB if LocalStorage was wiped by Android storage cleaner
    const checkRecovery = async () => {
      const isDefaultUser = settings.googleChatUserName === 'Pracownik';
      const hasNoBreaks = breaks.length === 0;

      if (isDefaultUser || hasNoBreaks) {
        const [backupSettings, backupBreaks] = await Promise.all([
          restoreFromIndexedDB<UserSettings>('settings'),
          restoreFromIndexedDB<BreakRecord[]>('breaks'),
        ]);

        if (backupSettings && backupSettings.googleChatUserName && backupSettings.googleChatUserName !== 'Pracownik') {
          console.log('🔄 Przywrócono ustawienia użytkownika z trwałej bazy IndexedDB!');
          setSettings((prev) => {
            const merged = { ...prev, ...backupSettings };
            try {
              localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }

        if (backupBreaks && backupBreaks.length > 0 && breaks.length === 0) {
          console.log(`🔄 Przywrócono ${backupBreaks.length} przerw z trwałej bazy IndexedDB!`);
          setBreaks(backupBreaks);
          try {
            localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(backupBreaks));
          } catch {}
        }
      }
    };

    checkRecovery();

    // 2. Real-time sync across multiple open browser tabs / PWA windows
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === SETTINGS_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setSettings((prev) => ({ ...prev, ...parsed }));
        } catch {}
      } else if (e.key === RECORDS_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setBreaks(parsed);
          }
        } catch {}
      } else if (e.key === ACTIVE_BREAK_KEY) {
        try {
          const parsed = e.newValue ? JSON.parse(e.newValue) : null;
          setActiveBreak(parsed);
        } catch {}
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  // Save active break
  useEffect(() => {
    if (activeBreak) {
      localStorage.setItem(ACTIVE_BREAK_KEY, JSON.stringify(activeBreak));
      lastVibratedMinuteRef.current = -1;
    } else {
      localStorage.removeItem(ACTIVE_BREAK_KEY);
      warningAlarmFiredRef.current = false;
      limitAlarmFiredRef.current = false;
      lastVibratedMinuteRef.current = -1;
      setCurrentBreakSeconds(0);
      clearAppBadge();
    }
  }, [activeBreak]);

  // Stop built-in lock-screen media player whenever no break is active or setting is disabled
  useEffect(() => {
    if (!activeBreak || settings.lockScreenPlayerEnabled === false) {
      stopLockScreenMediaPlayer();
    }
  }, [activeBreak, settings.lockScreenPlayerEnabled]);

  // Save logs
  useEffect(() => {
    localStorage.setItem(WEBHOOK_LOGS_KEY, JSON.stringify(webhookLogs.slice(0, 50)));
  }, [webhookLogs]);

  const addWebhookLog = (log: WebhookLog) => {
    setWebhookLogs((prev) => [log, ...prev].slice(0, 50));
    setLastWebhookStatus({
      status: log.status,
      message: log.message,
    });
  };

  // Timer interval for active break with Web Worker & background keep-alive
  useEffect(() => {
    if (!activeBreak) {
      stopBackgroundKeepAlive();
      releaseScreenWakeLock();
      return;
    }

    // Keep background audio active on mobile devices
    startBackgroundKeepAlive();

    if (settings.keepScreenAwakeDuringBreak) {
      requestScreenWakeLock();
    }

    const updateTimer = () => {
      const startMs = new Date(activeBreak.startTime).getTime();
      const nowMs = Date.now();
      const elapsed = Math.max(0, Math.floor((nowMs - startMs) / 1000));
      setCurrentBreakSeconds(elapsed);

      // Pocket vibration during countdown:
      // Vibrates periodically (e.g. every 1 or 5 min), but ONLY when screen is locked/hidden if configured
      if (settings.vibrateEnabled !== false && settings.countdownVibrationEnabled !== false) {
        const isLocked = isScreenLockedOrHidden();
        const canVibrate = settings.vibrateOnlyWhenScreenLocked ? isLocked : true;
        if (canVibrate) {
          const elapsedMinutes = Math.floor(elapsed / 60);
          const interval = Math.max(1, settings.countdownVibrationIntervalMinutes || 1);
          if (
            elapsedMinutes > 0 &&
            elapsedMinutes % interval === 0 &&
            elapsed % 60 === 0 &&
            lastVibratedMinuteRef.current !== elapsedMinutes
          ) {
            lastVibratedMinuteRef.current = elapsedMinutes;
            triggerCountdownTick(elapsedMinutes);
          }
        }
      }
    };

    updateTimer();

    // Listen to visibilitychange so returning to the app immediately recalculates exact seconds
    // and locking the phone provides instant confirmation vibration
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        updateTimer();
        if (settings.lockScreenPlayerEnabled !== false) {
          syncLockScreenMediaPlayer();
        }
        if (settings.keepScreenAwakeDuringBreak) {
          requestScreenWakeLock();
        }
      } else if (document.visibilityState === 'hidden' && activeBreak) {
        // Screen was just locked during an active break
        if (settings.vibrateEnabled !== false && settings.countdownVibrationEnabled !== false) {
          triggerScreenLockConfirmation();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    let worker: Worker | null = null;
    let fallbackInterval: any = null;

    try {
      const workerCode = `
        let timer = null;
        self.onmessage = function(e) {
          if (e.data === 'start') {
            if (timer) clearInterval(timer);
            timer = setInterval(function() {
              self.postMessage('tick');
            }, 1000);
          } else if (e.data === 'stop') {
            if (timer) {
              clearInterval(timer);
              timer = null;
            }
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);

      worker.onmessage = () => {
        updateTimer();
      };
      worker.postMessage('start');

      // Also standard interval
      fallbackInterval = setInterval(updateTimer, 1000);

      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        releaseScreenWakeLock();
        if (worker) {
          worker.postMessage('stop');
          worker.terminate();
          URL.revokeObjectURL(workerUrl);
        }
        if (fallbackInterval) {
          clearInterval(fallbackInterval);
        }
      };
    } catch (e) {
      fallbackInterval = setInterval(updateTimer, 1000);
      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        releaseScreenWakeLock();
        clearInterval(fallbackInterval);
      };
    }
  }, [activeBreak, settings.keepScreenAwakeDuringBreak]);

  // Current day key based on resetHour with active timer and visibility change listener
  const [currentDayKey, setCurrentDayKey] = useState<string>(() => getDayKey(new Date(), settings.resetHour));

  useEffect(() => {
    const checkDay = () => {
      const key = getDayKey(new Date(), settings.resetHour);
      setCurrentDayKey((prev) => (prev !== key ? key : prev));
    };

    checkDay();
    const interval = setInterval(checkDay, 10000); // Check every 10 seconds
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkDay();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [settings.resetHour]);

  // Breaks completed today (resiliently matches both b.dayKey and actual b.startTime against currentDayKey)
  const todayCompletedBreaks = useMemo(() => {
    return breaks.filter((b) => {
      if (b.dayKey === currentDayKey) return true;
      if (b.startTime) {
        try {
          return getDayKey(new Date(b.startTime), settings.resetHour) === currentDayKey;
        } catch {}
      }
      return false;
    });
  }, [breaks, currentDayKey, settings.resetHour]);

  const todayCompletedSeconds = useMemo(() => {
    return todayCompletedBreaks.reduce((acc, curr) => acc + (curr.durationSeconds || 0), 0);
  }, [todayCompletedBreaks]);

  // Total seconds used today (completed + current ongoing)
  const totalUsedSecondsToday = todayCompletedSeconds + (activeBreak ? currentBreakSeconds : 0);
  const allowanceSeconds = settings.dailyAllowanceMinutes * 60;
  const remainingSeconds = allowanceSeconds - totalUsedSecondsToday;

  const todaySummary: DayBreakSummary = useMemo(() => {
    return {
      dayKey: currentDayKey,
      date: new Date(),
      breaks: todayCompletedBreaks,
      totalSeconds: totalUsedSecondsToday,
      allowanceSeconds,
      isOverLimit: remainingSeconds < 0,
      remainingSeconds,
    };
  }, [currentDayKey, todayCompletedBreaks, totalUsedSecondsToday, allowanceSeconds, remainingSeconds]);

  // Keep App Badge synchronized with remaining minutes on phone home screen icon
  useEffect(() => {
    if (settings.appBadgeEnabled !== false && activeBreak) {
      const remainingMinutes = Math.max(0, Math.ceil(todaySummary.remainingSeconds / 60));
      updateAppBadge(remainingMinutes);
    } else {
      clearAppBadge();
    }
  }, [activeBreak, todaySummary.remainingSeconds, settings.appBadgeEnabled]);

  // In-app Sound & Vibration Alarm Monitor (all lock-screen/background notifications come strictly from real OneSignal Push)
  useEffect(() => {
    if (!activeBreak) return;

    const warningThresholdSeconds = settings.warningMinutesBeforeEnd * 60;

    // 1. Check warning alarm (e.g. 3 minutes remaining)
    if (
      remainingSeconds <= warningThresholdSeconds &&
      remainingSeconds > 0 &&
      !warningAlarmFiredRef.current
    ) {
      warningAlarmFiredRef.current = true;
      if (settings.soundAlertsEnabled) {
        playWarningAlarm(settings.alarmVolume ?? 80, settings.alarmSoundPreset ?? 'classic');
      }
      if (settings.vibrateEnabled !== false) {
        triggerWarningVibration();
      }
    }

    // 2. Check 0 min limit alarm
    if (remainingSeconds <= 0 && !limitAlarmFiredRef.current) {
      limitAlarmFiredRef.current = true;
      if (settings.soundAlertsEnabled) {
        playLimitReachedAlarm(settings.alarmVolume ?? 80, settings.alarmSoundPreset ?? 'classic');
      }
      if (settings.vibrateEnabled !== false) {
        triggerLimitReachedVibration();
      }
    }
  }, [activeBreak, remainingSeconds, settings]);

  // START BREAK
  const startBreak = async (note?: string) => {
    if (isStartingRef.current || activeBreak) return;
    isStartingRef.current = true;
    setTimeout(() => {
      isStartingRef.current = false;
    }, 1200);

    const now = new Date();
    const dayKey = getDayKey(now, settings.resetHour);

    const newBreak: BreakRecord = {
      id: `brk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      startTime: now.toISOString(),
      endTime: null,
      durationSeconds: 0,
      note: note || '',
      dayKey,
    };

    warningAlarmFiredRef.current = false;
    limitAlarmFiredRef.current = false;
    setActiveBreak(newBreak);
    playToggleFeedback(true, settings.alarmVolume ?? 80);

    // Synchronously activate background audio within user click gesture
    startBackgroundKeepAlive();

    // Activate screen wake lock if enabled
    if (settings.keepScreenAwakeDuringBreak) {
      requestScreenWakeLock();
    }

    // Save undo state
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    setUndoState({
      type: 'start',
      label: 'Rozpoczęto przerwę',
      timestamp: Date.now(),
      payload: { breakId: newBreak.id },
    });
    undoTimeoutRef.current = setTimeout(() => {
      setUndoState(null);
    }, 8000);

    const totalRemainingAtStart = Math.max(0, allowanceSeconds - todayCompletedSeconds);
    const warningThresholdSeconds = settings.warningMinutesBeforeEnd * 60;
    const warningDelaySeconds = Math.max(0, totalRemainingAtStart - warningThresholdSeconds);
    const limitDelaySeconds = Math.max(0, totalRemainingAtStart);
    const overtimeDelaySeconds = limitDelaySeconds + 5 * 60;

    const nowMs = now.getTime();
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const startDate = new Date(nowMs);
    const returnDate = new Date(nowMs + limitDelaySeconds * 1000);
    const startTimeLabel = `${pad2(startDate.getHours())}:${pad2(startDate.getMinutes())}`;
    const returnTimeLabel = `${pad2(returnDate.getHours())}:${pad2(returnDate.getMinutes())}`;
    const remainingMinutes = Math.max(1, Math.ceil(totalRemainingAtStart / 60));

    // Synchronously start built-in lock-screen live timer (Android MediaStyle player) inside user click gesture
    if (settings.lockScreenPlayerEnabled !== false) {
      startLockScreenMediaPlayer({
        durationSeconds: limitDelaySeconds > 0 ? limitDelaySeconds : allowanceSeconds,
        elapsedSeconds: 0,
        startTimestampMs: nowMs,
        returnTimeLabel,
        isOverLimit: limitDelaySeconds <= 0,
      });
    }

    if (settings.oneSignalEnabled !== false) {
      scheduleOneSignalBreakAlarms({
        appId: settings.oneSignalAppId || DEFAULT_ONESIGNAL_APP_ID,
        proxyUrl: settings.oneSignalProxyUrl || settings.googleSheetsUrl || DEFAULT_TEAM_SHEETS_URL,
        sendStartPush: true,
        startTimeLabel,
        returnTimeLabel,
        remainingMinutes,
        warningTimeMs: nowMs + warningDelaySeconds * 1000,
        limitTimeMs: nowMs + limitDelaySeconds * 1000,
        overtimeTimeMs: nowMs + overtimeDelaySeconds * 1000,
        warningMinutes: settings.warningMinutesBeforeEnd,
        allowanceMinutes: settings.dailyAllowanceMinutes,
        userName: settings.googleChatUserName || 'Pracownik',
      }).catch(() => {});
    }

    const webhookToUse = (settings.googleChatWebhookUrl && settings.googleChatWebhookUrl.trim()) || TEAM_SHARED_WEBHOOK;
    setLastWebhookStatus({ status: 'sending', message: 'Wysyłanie na Google Chat...' });
    sendGoogleChatWebhook({
      webhookUrl: webhookToUse,
      userName: settings.googleChatUserName || 'Pracownik',
      action: 'start',
      breakId: newBreak.id,
      totalUsedSecondsToday: todayCompletedSeconds,
      dailyAllowanceSeconds: allowanceSeconds,
      simpleChatMessages: settings.simpleChatMessages,
      startMessageText: settings.startMessageText,
      stopMessageText: settings.stopMessageText,
      includeNameInSimpleMessage: settings.includeNameInSimpleMessage !== false,
    }).then((log) => addWebhookLog(log));
  };

  const stopBreak = async (note?: string, subtractMinutes?: number) => {
    if (isStoppingRef.current || !activeBreak) return;
    isStoppingRef.current = true;
    setTimeout(() => {
      isStoppingRef.current = false;
    }, 1200);

    cancelServiceWorkerAlarms();
    stopLockScreenMediaPlayer();
    cancelOneSignalBreakAlarms(settings.oneSignalProxyUrl || settings.googleSheetsUrl);

    const now = new Date();
    const startMs = new Date(activeBreak.startTime).getTime();

    // Calculate adjusted end time if subtractMinutes is provided
    let endMs = now.getTime();
    if (subtractMinutes && subtractMinutes > 0) {
      endMs = Math.max(startMs + 1000, endMs - subtractMinutes * 60 * 1000);
    }
    const duration = Math.max(1, Math.round((endMs - startMs) / 1000));
    const endDate = new Date(endMs);

    let finalNote = note !== undefined ? note : activeBreak.note;
    if (subtractMinutes && subtractMinutes > 0 && !note) {
      finalNote = activeBreak.note 
        ? `${activeBreak.note} (korekta -${subtractMinutes} min)`
        : `Korekta -${subtractMinutes} min`;
    }

    const completed: BreakRecord = {
      ...activeBreak,
      endTime: endDate.toISOString(),
      durationSeconds: duration,
      note: finalNote,
    };

    setBreaks((prev) => {
      // Prevent duplicate saving
      if (prev.some((b) => b.id === completed.id || (b.startTime === completed.startTime && b.endTime === completed.endTime))) {
        return prev;
      }
      return [completed, ...prev];
    });
    setActiveBreak(null);
    releaseScreenWakeLock();
    clearSystemNotificationBar();
    stopBackgroundKeepAlive();
    cancelServiceWorkerAlarms();
    playToggleFeedback(false, settings.alarmVolume ?? 80);

    // Save undo state for stop
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    setUndoState({
      type: 'stop',
      label: 'Zakończono przerwę',
      timestamp: Date.now(),
      payload: { completedBreak: completed },
    });
    undoTimeoutRef.current = setTimeout(() => {
      setUndoState(null);
    }, 8000);

    const newTotalToday = todayCompletedSeconds + duration;

    const webhookToUse = (settings.googleChatWebhookUrl && settings.googleChatWebhookUrl.trim()) || TEAM_SHARED_WEBHOOK;
    setLastWebhookStatus({ status: 'sending', message: 'Wysyłanie na Google Chat...' });
    sendGoogleChatWebhook({
      webhookUrl: webhookToUse,
      userName: settings.googleChatUserName || 'Pracownik',
      action: 'stop',
      breakId: completed.id,
      currentBreakDurationSeconds: duration,
      totalUsedSecondsToday: newTotalToday,
      dailyAllowanceSeconds: allowanceSeconds,
      simpleChatMessages: settings.simpleChatMessages,
      startMessageText: settings.startMessageText,
      stopMessageText: settings.stopMessageText,
      includeNameInSimpleMessage: settings.includeNameInSimpleMessage !== false,
    }).then((log) => addWebhookLog(log));

    // Auto-save backup to Google Drive if signed in
    if (googleUser) {
      setTimeout(async () => {
        try {
          const allBreaks = [completed, ...breaks.filter((b) => b.id !== completed.id)];
          const success = await saveBackupToGoogleDrive(settings, allBreaks);
          if (success) {
            const syncTime = new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
            setLastGoogleSyncTime(syncTime);
            localStorage.setItem('przerwapro_last_google_sync', syncTime);
          }
        } catch {}
      }, 500);
    }

    // Auto-add to Android Calendar if enabled in settings
    if (settings.autoAddToCalendar) {
      setTimeout(() => {
        try {
          addBreakToAndroidCalendar(completed, settings.googleChatUserName);
        } catch (err) {
          console.warn('Auto calendar export error:', err);
        }
      }, 400);
    }

    // Auto-save completed break to sector Google Sheet if configured
    if (settings.googleSheetsUrl) {
      setTimeout(async () => {
        try {
          setIsSheetsSyncing(true);
          const res = await saveBreakToGoogleSheets(
            settings.googleSheetsUrl!,
            settings.googleChatUserName,
            completed,
            settings.googleChatWebhookUrl
          );
          if (res.success) {
            const syncTime = new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
            setLastSheetsSyncTime(syncTime);
            localStorage.setItem('przerwapro_last_sheets_sync', syncTime);
            setSheetsSyncStatus({ status: 'success', message: res.message });
          } else {
            setSheetsSyncStatus({ status: 'error', message: res.message });
          }
        } catch (err: any) {
          setSheetsSyncStatus({ status: 'error', message: err?.message || 'Błąd zapisu w Arkuszu' });
        } finally {
          setIsSheetsSyncing(false);
        }
      }, 500);
    }
  };

  const addBreakToCalendar = (b: BreakRecord) => {
    addBreakToAndroidCalendar(b, settings.googleChatUserName);
  };

  const exportDayToICS = (dayKey?: string) => {
    const targetKey = dayKey || todaySummary.dayKey;
    const dayBreaks = breaks.filter((b) => b.dayKey === targetKey);
    exportBreaksToICSFile(dayBreaks, `przerwy_${targetKey}.ics`, settings.googleChatUserName);
  };

  const dismissUndo = () => {
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    setUndoState(null);
  };

  const undoLastAction = () => {
    if (!undoState) return;
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);

    if (undoState.type === 'start') {
      setActiveBreak(null);
      clearSystemNotificationBar();
      stopBackgroundKeepAlive();
      stopLockScreenMediaPlayer();
      cancelServiceWorkerAlarms();
      cancelOneSignalBreakAlarms(settings.oneSignalProxyUrl || settings.googleSheetsUrl);
    } else if (undoState.type === 'stop') {
      const { completedBreak } = undoState.payload || {};
      if (completedBreak) {
        setBreaks((prev) => prev.filter((b) => b.id !== completedBreak.id));
        setActiveBreak({
          ...completedBreak,
          endTime: null,
        });
        if (settings.lockScreenPlayerEnabled !== false && completedBreak.startTime) {
          const startMs = new Date(completedBreak.startTime).getTime();
          const elapsedSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
          const completedBeforeThis = Math.max(0, todayCompletedSeconds - (completedBreak.durationSeconds || 0));
          const totalRemainingAtStart = Math.max(0, allowanceSeconds - completedBeforeThis);
          const returnDate = new Date(startMs + totalRemainingAtStart * 1000);
          const pad2 = (n: number) => String(n).padStart(2, '0');
          const returnTimeLabel = `${pad2(returnDate.getHours())}:${pad2(returnDate.getMinutes())}`;
          startLockScreenMediaPlayer({
            durationSeconds: totalRemainingAtStart > 0 ? totalRemainingAtStart : allowanceSeconds,
            elapsedSeconds: elapsedSec,
            startTimestampMs: startMs,
            returnTimeLabel,
            isOverLimit: totalRemainingAtStart <= 0 || elapsedSec >= totalRemainingAtStart,
          });
        }
      }
    }
    setUndoState(null);
  };

  const deleteBreak = (id: string) => {
    setBreaks((prev) => prev.filter((b) => b.id !== id));
  };

  const updateBreak = (id: string, updates: Partial<BreakRecord>) => {
    setBreaks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, ...updates } : b))
    );
  };

  const addManualBreak = (record: { startTime: string; endTime: string; note?: string }) => {
    const start = new Date(record.startTime);
    const end = new Date(record.endTime);
    const duration = Math.max(1, Math.round((end.getTime() - start.getTime()) / 1000));
    const dayKey = getDayKey(start, settings.resetHour);

    const newBreak: BreakRecord = {
      id: `brk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      startTime: record.startTime,
      endTime: record.endTime,
      durationSeconds: duration,
      note: record.note || '',
      dayKey,
    };

    setBreaks((prev) => [newBreak, ...prev].sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
  };

  const clearTodayBreaks = () => {
    setBreaks((prev) => prev.filter((b) => b.dayKey !== currentDayKey));
    if (activeBreak) {
      setActiveBreak(null);
      stopLockScreenMediaPlayer();
    }
  };

  const clearAllHistory = () => {
    setBreaks([]);
    setActiveBreak(null);
    stopLockScreenMediaPlayer();
    setWebhookLogs([]);
  };

  const testWebhook = async () => {
    const webhookToUse = (settings.googleChatWebhookUrl && settings.googleChatWebhookUrl.trim()) || TEAM_SHARED_WEBHOOK;
    setLastWebhookStatus({ status: 'sending', message: 'Testowanie połączenia z Google Chat...' });
    const log = await sendGoogleChatWebhook({
      webhookUrl: webhookToUse,
      userName: settings.googleChatUserName || 'Pracownik',
      action: 'test',
      totalUsedSecondsToday,
      dailyAllowanceSeconds: allowanceSeconds,
      simpleChatMessages: settings.simpleChatMessages,
      startMessageText: settings.startMessageText,
      stopMessageText: settings.stopMessageText,
      includeNameInSimpleMessage: settings.includeNameInSimpleMessage !== false,
    });
    addWebhookLog(log);
    return log;
  };

  const retryLastWebhook = async (): Promise<WebhookLog> => {
    const isCurrentlyActive = !!activeBreak;
    const action = isCurrentlyActive ? 'start' : 'stop';
    const webhookToUse = (settings.googleChatWebhookUrl && settings.googleChatWebhookUrl.trim()) || TEAM_SHARED_WEBHOOK;
    setLastWebhookStatus({ status: 'sending', message: 'Ponawianie wysyłania na Google Chat...' });
    const log = await sendGoogleChatWebhook({
      webhookUrl: webhookToUse,
      userName: settings.googleChatUserName || 'Pracownik',
      action,
      totalUsedSecondsToday,
      dailyAllowanceSeconds: allowanceSeconds,
      currentBreakDurationSeconds: currentBreakSeconds,
      simpleChatMessages: settings.simpleChatMessages,
      startMessageText: settings.startMessageText,
      stopMessageText: settings.stopMessageText,
      includeNameInSimpleMessage: settings.includeNameInSimpleMessage !== false,
    });
    addWebhookLog(log);
    return log;
  };

  const syncFromGoogleSheets = async (manual: boolean = false): Promise<boolean> => {
    if (!settings.googleSheetsUrl) {
      if (manual) {
        setSheetsSyncStatus({ status: 'error', message: 'Wklej najpierw adres skryptu Google Apps Script w Ustawieniach.' });
      }
      return false;
    }

    setIsSheetsSyncing(true);
    setSheetsSyncStatus({ status: 'syncing', message: 'Pobieranie historii przerw z Arkusza Google...' });

    try {
      // Pobierz przerwy dla bieżącego użytkownika (lub wszystkich jeśli imię nie jest ustawione)
      const targetUser = (settings.googleChatUserName && settings.googleChatUserName !== 'Pracownik')
        ? settings.googleChatUserName
        : undefined;

      const res = await fetchBreaksFromGoogleSheets(settings.googleSheetsUrl, targetUser);
      if (res.success && res.breaks) {
        setBreaks((prev) => {
          // Łączenie z auto-deduplikacją (po id lub identycznym czasie startu i końca)
          const merged = [...prev];
          let addedCount = 0;
          for (const incoming of res.breaks!) {
            const exists = merged.some(
              (b) => b.id === incoming.id || (b.startTime === incoming.startTime && b.endTime === incoming.endTime)
            );
            if (!exists) {
              merged.push(incoming);
              addedCount++;
            }
          }
          return merged.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
        });

        const syncTime = new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
        setLastSheetsSyncTime(syncTime);
        localStorage.setItem('przerwapro_last_sheets_sync', syncTime);
        setSheetsSyncStatus({
          status: 'success',
          message: res.breaks.length > 0
            ? `Pomyślnie zsynchronizowano ${res.breaks.length} przerw z Arkusza Google!`
            : 'Arkusz połączony poprawnie (brak wpisów do pobrania).',
        });
        return true;
      } else {
        setSheetsSyncStatus({ status: 'error', message: res.message });
        return false;
      }
    } catch (err: any) {
      setSheetsSyncStatus({ status: 'error', message: err?.message || 'Błąd pobierania danych z Arkusza.' });
      return false;
    } finally {
      setIsSheetsSyncing(false);
    }
  };

  const testGoogleSheets = async (customUrl?: string): Promise<{ success: boolean; message: string; spreadsheetTitle?: string; correctedUrl?: string }> => {
    const urlToTest = customUrl || settings.googleSheetsUrl;
    if (!urlToTest) {
      return { success: false, message: 'Wklej najpierw adres URL aplikacji internetowej Google Apps Script.' };
    }
    setIsSheetsSyncing(true);
    try {
      const res = await testGoogleSheetsConnection(urlToTest);
      if (res.correctedUrl) {
        updateSettings({ googleSheetsUrl: res.correctedUrl });
      }
      if (res.success) {
        setSheetsSyncStatus({ status: 'success', message: res.message });
      } else {
        setSheetsSyncStatus({ status: 'error', message: res.message });
      }
      return res;
    } finally {
      setIsSheetsSyncing(false);
    }
  };

  // OneSignal Web Push actions (automatically reuses Google Sheets Apps Script URL when separate proxy is empty)
  const resolveEffectiveOneSignalProxy = (customProxyUrl?: string): string => {
    const raw =
      customProxyUrl !== undefined
        ? customProxyUrl.trim() || (settings.googleSheetsUrl || '').trim()
        : (settings.oneSignalProxyUrl || '').trim() || (settings.googleSheetsUrl || '').trim();
    return normalizeOneSignalProxyUrl(raw);
  };

  const refreshOneSignalStatus = async (customAppId?: string, customProxyUrl?: string): Promise<OneSignalStatus> => {
    setIsOneSignalBusy(true);
    try {
      const appIdToUse = customAppId !== undefined ? customAppId : settings.oneSignalAppId;
      const proxyToUse = resolveEffectiveOneSignalProxy(customProxyUrl);
      const status = await getOneSignalStatus(appIdToUse, proxyToUse);
      setOneSignalStatus(status);
      return status;
    } finally {
      setIsOneSignalBusy(false);
    }
  };

  const enableOneSignalPush = async (
    customAppId?: string,
    customProxyUrl?: string
  ): Promise<{ success: boolean; message: string }> => {
    setIsOneSignalBusy(true);
    try {
      const appIdToUse = (customAppId !== undefined ? customAppId : settings.oneSignalAppId || '').trim();
      const normalizedSheets = normalizeOneSignalProxyUrl(settings.googleSheetsUrl);
      const explicitProxy = customProxyUrl !== undefined ? normalizeOneSignalProxyUrl(customProxyUrl) : settings.oneSignalProxyUrl;
      const effectiveProxy = resolveEffectiveOneSignalProxy(customProxyUrl);
      const proxyToSave = explicitProxy && explicitProxy === normalizedSheets ? '' : (explicitProxy || '');

      if (customAppId !== undefined || customProxyUrl !== undefined) {
        updateSettings({
          oneSignalAppId: appIdToUse,
          oneSignalProxyUrl: proxyToSave,
          oneSignalEnabled: true,
        });
      }

      const res = await subscribeOneSignalDevice(appIdToUse, effectiveProxy, settings.googleChatUserName);
      if (res.appId && !appIdToUse) {
        updateSettings({ oneSignalAppId: res.appId, oneSignalEnabled: true });
      }
      const nextStatus = await getOneSignalStatus(res.appId || appIdToUse, effectiveProxy);
      setOneSignalStatus(nextStatus);
      return { success: res.success, message: res.message };
    } finally {
      setIsOneSignalBusy(false);
    }
  };

  const sendTestOneSignalPush = async (
    delaySeconds = 5,
    customAppId?: string,
    customProxyUrl?: string
  ): Promise<{ success: boolean; message: string }> => {
    setIsOneSignalBusy(true);
    try {
      const appIdToUse = customAppId !== undefined ? customAppId : settings.oneSignalAppId;
      const proxyToUse = resolveEffectiveOneSignalProxy(customProxyUrl);
      return await sendOneSignalTestPush({
        appId: appIdToUse,
        proxyUrl: proxyToUse,
        delaySeconds,
        userName: settings.googleChatUserName,
      });
    } finally {
      setIsOneSignalBusy(false);
    }
  };

  const testSoundAlarm = (type: 'warning' | 'final', volume?: number, preset?: AlarmSoundPreset) => {
    const vol = volume !== undefined ? volume : (settings.alarmVolume ?? 80);
    const soundPreset = preset ?? settings.alarmSoundPreset ?? 'classic';
    if (type === 'warning') {
      playWarningAlarm(vol, soundPreset);
    } else {
      playLimitReachedAlarm(vol, soundPreset);
    }
  };

  const testVibration = (type: 'tick' | 'warning' | 'lock' | 'strong' = 'strong'): boolean => {
    if (type === 'tick') {
      triggerSystemVibration(getTickPattern(1));
      return true;
    } else if (type === 'lock') {
      triggerSystemVibration(getButtonPattern());
      return true;
    } else if (type === 'warning') {
      triggerSystemVibration(getWarningPattern());
      return true;
    } else {
      // Full power test vibration sequence (Turbo / Maximum)
      triggerSystemVibration(getWarningPattern());
      return true;
    }
  };

  const fastForwardSeconds = (sec: number) => {
    if (!activeBreak) {
      startBreak('Symulacja podglądu');
      setTimeout(() => {
        setActiveBreak((prev) => {
          if (!prev) return null;
          const currentStart = new Date(prev.startTime).getTime();
          return {
            ...prev,
            startTime: new Date(currentStart - sec * 1000).toISOString(),
          };
        });
      }, 60);
      return;
    }

    setActiveBreak((prev) => {
      if (!prev) return null;
      const currentStart = new Date(prev.startTime).getTime();
      return {
        ...prev,
        startTime: new Date(currentStart - sec * 1000).toISOString(),
      };
    });
  };

  const jumpToAlarmTest = (mode: 'warning' | 'limit') => {
    const allowanceSec = settings.dailyAllowanceMinutes * 60;
    const warningSec = settings.warningMinutesBeforeEnd * 60;
    const alreadyUsed = todayCompletedSeconds;

    // Remaining seconds before warning: (allowanceSec - alreadyUsed) - warningSec
    // To trigger warning in 10 seconds:
    const targetElapsedSeconds = mode === 'warning'
      ? Math.max(0, allowanceSec - alreadyUsed - warningSec - 10)
      : Math.max(0, allowanceSec - alreadyUsed - 10);

    const newStartTime = new Date(Date.now() - targetElapsedSeconds * 1000).toISOString();

    if (mode === 'warning') {
      warningAlarmFiredRef.current = false;
    } else {
      limitAlarmFiredRef.current = false;
    }

    if (!activeBreak) {
      const now = new Date();
      const dayKey = getDayKey(now, settings.resetHour);
      const newBreak: BreakRecord = {
        id: `brk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        startTime: newStartTime,
        endTime: null,
        durationSeconds: targetElapsedSeconds,
        note: `Test (${mode === 'warning' ? 'ostrzeżenie 3 min' : 'limit 30 min'})`,
        dayKey,
      };
      setActiveBreak(newBreak);
      startBackgroundKeepAlive();
    } else {
      setActiveBreak((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          startTime: newStartTime,
        };
      });
    }
  };

  const exportDataJSON = () => {
    return JSON.stringify(
      {
        settings,
        breaks,
        exportedAt: new Date().toISOString(),
        version: '1.0.0',
      },
      null,
      2
    );
  };

  const importDataJSON = (jsonStr: string): boolean => {
    try {
      const data = JSON.parse(jsonStr);
      if (Array.isArray(data.breaks)) {
        setBreaks(data.breaks);
      }
      if (data.settings && typeof data.settings === 'object') {
        updateSettings(data.settings);
      }
      return true;
    } catch (e) {
      console.error('Import error:', e);
      return false;
    }
  };

  // Handle URL shortcut triggers e.g. from PWA shortcut or widget (?action=start / ?action=stop)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const action = url.searchParams.get('action');

    // Check if coworker scanned QR code or clicked shared link with ?webhook=...
    const webhookParam = url.searchParams.get('webhook');
    if (webhookParam) {
      try {
        const decodedWebhook = decodeURIComponent(webhookParam);
        updateSettings({
          googleChatWebhookUrl: decodedWebhook,
          includeNameInSimpleMessage: true,
        });
      } catch {
        updateSettings({
          googleChatWebhookUrl: webhookParam,
          includeNameInSimpleMessage: true,
        });
      }
      url.searchParams.delete('webhook');
      window.history.replaceState({}, '', url.toString());
    }

    // Check if coworker scanned QR code or clicked shared link with ?sheets=...
    const sheetsParam = url.searchParams.get('sheets');
    if (sheetsParam) {
      try {
        const decodedSheets = decodeURIComponent(sheetsParam);
        updateSettings({
          googleSheetsUrl: decodedSheets,
        });
      } catch {
        updateSettings({
          googleSheetsUrl: sheetsParam,
        });
      }
      url.searchParams.delete('sheets');
      window.history.replaceState({}, '', url.toString());
    }

    // Check if coworker scanned QR code or clicked shared link with ?os_app=... / ?os_proxy=...
    const osAppParam = url.searchParams.get('os_app');
    const osProxyParam = url.searchParams.get('os_proxy');
    if (osAppParam || osProxyParam) {
      const updates: Partial<UserSettings> = { oneSignalEnabled: true };
      if (osAppParam) {
        try {
          updates.oneSignalAppId = decodeURIComponent(osAppParam).trim();
        } catch {
          updates.oneSignalAppId = osAppParam.trim();
        }
        url.searchParams.delete('os_app');
      }
      if (osProxyParam) {
        try {
          updates.oneSignalProxyUrl = normalizeOneSignalProxyUrl(decodeURIComponent(osProxyParam));
        } catch {
          updates.oneSignalProxyUrl = normalizeOneSignalProxyUrl(osProxyParam);
        }
        url.searchParams.delete('os_proxy');
      }
      updateSettings(updates);
      window.history.replaceState({}, '', url.toString());
    }

    if (action === 'start' && !activeBreak) {
      startBreak();
      url.searchParams.delete('action');
      window.history.replaceState({}, '', url.toString());
    } else if (action === 'stop' && activeBreak) {
      stopBreak();
      url.searchParams.delete('action');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  // Auto-check OneSignal backend & device subscription status
  useEffect(() => {
    refreshOneSignalStatus(settings.oneSignalAppId, settings.oneSignalProxyUrl || settings.googleSheetsUrl).catch(() => {});
  }, [settings.oneSignalAppId, settings.oneSignalProxyUrl, settings.googleSheetsUrl]);

  // Auto-restore breaks from Google Sheets if local history is empty and Google Sheets URL is configured
  useEffect(() => {
    if (settings.googleSheetsUrl && breaks.length === 0) {
      syncFromGoogleSheets(false);
    }
  }, [settings.googleSheetsUrl]);

  // Handle background notification clicks & broadcast channel triggers
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const channel = getControlChannel();
    let lastActionHandledMs = 0;
    const handleActionMessage = (action: string) => {
      const now = Date.now();
      if (now - lastActionHandledMs < 1200) return;
      lastActionHandledMs = now;

      if (action === 'start') {
        startBreak('Pasek powiadomień');
      } else if (action === 'stop') {
        stopBreak();
      }
    };

    if (channel) {
      channel.onmessage = (event) => {
        if (event.data && event.data.type === 'NOTIFICATION_ACTION') {
          handleActionMessage(event.data.action);
        }
      };
    }

    const swMessageHandler = (event: MessageEvent) => {
      if (event.data && event.data.type === 'NOTIFICATION_ACTION') {
        handleActionMessage(event.data.action);
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', swMessageHandler);
    }

    return () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', swMessageHandler);
      }
    };
  }, [startBreak, stopBreak]);

  // Ensure any leftover legacy fake local notification bar from older app versions is cleared
  useEffect(() => {
    clearSystemNotificationBar();
    cancelServiceWorkerAlarms();
  }, []);

  return (
    <BreakContext.Provider
      value={{
        settings,
        updateSettings,
        breaks,
        activeBreak,
        currentBreakSeconds,
        todaySummary,
        webhookLogs,
        startBreak,
        stopBreak,
        deleteBreak,
        updateBreak,
        addManualBreak,
        clearTodayBreaks,
        clearAllHistory,
        testWebhook,
        testSoundAlarm,
        testVibration,
        lastWebhookStatus,
        exportDataJSON,
        importDataJSON,
        fastForwardSeconds,
        jumpToAlarmTest,
        undoState,
        undoLastAction,
        dismissUndo,
        powerOffWarning,
        resolvePowerOffBreak,
        googleUser,
        isGoogleSyncing,
        lastGoogleSyncTime,
        authError,
        clearAuthError,
        signInGoogle,
        signOutGoogle,
        manualGoogleSync,
        addBreakToCalendar,
        exportDayToICS,
        retryLastWebhook,
        isSheetsSyncing,
        lastSheetsSyncTime,
        sheetsSyncStatus,
        syncFromGoogleSheets,
        testGoogleSheets,
        oneSignalStatus,
        isOneSignalBusy,
        refreshOneSignalStatus,
        enableOneSignalPush,
        sendTestOneSignalPush,
      }}
    >
      {children}
    </BreakContext.Provider>
  );
};

export function useBreaks() {
  const context = useContext(BreakContext);
  if (!context) {
    throw new Error('useBreaks must be used within a BreakProvider');
  }
  return context;
}
