import React, { useState, useEffect } from 'react';
import { 
  X, 
  Settings, 
  Volume1,
  Volume2, 
  VolumeX, 
  Bell, 
  Send, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  RotateCcw, 
  Download, 
  Upload, 
  User, 
  Trash2,
  ExternalLink,
  Smartphone,
  Lock,
  ShieldCheck,
  Info,
  Cloud,
  CalendarPlus,
  FileSpreadsheet,
  Copy,
  Check,
  RefreshCw,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Zap,
} from 'lucide-react';
import { useBreaks } from '../context/BreakContext';
import { addBreakToAndroidCalendar } from '../utils/calendarService';
import { ALARM_SOUND_PRESETS } from '../utils/audioAlert';
import { resolveMacroDroidStopUrl, testMacroDroidWebhook } from '../utils/macroDroidService';
import type { AlarmSoundPreset } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ADMIN_EMAIL = 'baluch.arek@gmail.com';

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const {
    settings,
    updateSettings,
    testWebhook,
    testSoundAlarm,
    clearTodayBreaks,
    clearAllHistory,
    exportDataJSON,
    importDataJSON,
    googleUser,
    isGoogleSyncing,
    lastGoogleSyncTime,
    signInGoogle,
    signOutGoogle,
    manualGoogleSync,
    authError,
    clearAuthError,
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
  } = useBreaks();

  const isAdmin = (googleUser?.email || '').trim().toLowerCase() === ADMIN_EMAIL;

  const [userName, setUserName] = useState(settings.googleChatUserName);
  const [dailyAllowance, setDailyAllowance] = useState(settings.dailyAllowanceMinutes);
  const [warningMinutes, setWarningMinutes] = useState(settings.warningMinutesBeforeEnd);
  const [resetHour, setResetHour] = useState(settings.resetHour);
  const [soundAlerts, setSoundAlerts] = useState(settings.soundAlertsEnabled);
  const [alarmVolume, setAlarmVolume] = useState(settings.alarmVolume ?? 80);
  const [alarmSoundPreset, setAlarmSoundPreset] = useState<AlarmSoundPreset>(settings.alarmSoundPreset ?? 'classic');
  const [simpleChatMessages, setSimpleChatMessages] = useState(settings.simpleChatMessages ?? true);
  const [startMessageText, setStartMessageText] = useState(settings.startMessageText || 'start');
  const [stopMessageText, setStopMessageText] = useState(settings.stopMessageText || 'stop');
  const [includeNameInSimpleMessage, setIncludeNameInSimpleMessage] = useState(settings.includeNameInSimpleMessage !== false);

  const [vibrateEnabled, setVibrateEnabled] = useState(settings.vibrateEnabled ?? true);
  const [vibrationIntensity] = useState<'turbo' | 'strong' | 'light'>(settings.vibrationIntensity ?? 'turbo');
  const [countdownVibrationEnabled, setCountdownVibrationEnabled] = useState(settings.countdownVibrationEnabled ?? true);
  const [vibrateOnlyWhenScreenLocked, setVibrateOnlyWhenScreenLocked] = useState(settings.vibrateOnlyWhenScreenLocked ?? true);
  const [countdownVibrationIntervalMinutes, setCountdownVibrationIntervalMinutes] = useState(settings.countdownVibrationIntervalMinutes ?? 1);

  const [keepScreenAwake, setKeepScreenAwake] = useState(settings.keepScreenAwakeDuringBreak ?? false);
  const [appBadgeEnabled, setAppBadgeEnabled] = useState(settings.appBadgeEnabled !== false);
  const [autoAddToCalendar, setAutoAddToCalendar] = useState(settings.autoAddToCalendar ?? false);
  const [isTestingWebhook, setIsTestingWebhook] = useState(false);
  const [testWebhookResult, setTestWebhookResult] = useState<{ status: 'success' | 'error'; message: string } | null>(null);

  // Google Sheets state (admin)
  const [googleSheetsUrl, setGoogleSheetsUrl] = useState(settings.googleSheetsUrl || '');
  const [showSheetsGuide, setShowSheetsGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [testSheetsResult, setTestSheetsResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isTestingSheets, setIsTestingSheets] = useState(false);

  // OneSignal Web Push state
  const [oneSignalEnabled, setOneSignalEnabled] = useState(settings.oneSignalEnabled !== false);
  const [oneSignalAppId, setOneSignalAppId] = useState(settings.oneSignalAppId || '');
  const [oneSignalProxyUrl, setOneSignalProxyUrl] = useState(settings.oneSignalProxyUrl || '');
  const [showOneSignalGuide, setShowOneSignalGuide] = useState(false);
  const [copiedWorker, setCopiedWorker] = useState(false);
  const [oneSignalFeedback, setOneSignalFeedback] = useState<{ success: boolean; message: string } | null>(null);

  // MacroDroid Webhook state (personal per-phone timer & custom MP3 alarms)
  const [macroDroidEnabled, setMacroDroidEnabled] = useState(Boolean(settings.macroDroidEnabled));
  const [macroDroidStartUrl, setMacroDroidStartUrl] = useState(settings.macroDroidStartUrl || '');
  const [macroDroidStopUrl, setMacroDroidStopUrl] = useState(settings.macroDroidStopUrl || '');
  const [showMacroDroidPanel, setShowMacroDroidPanel] = useState(Boolean(settings.macroDroidEnabled));
  const [showMacroDroidGuide, setShowMacroDroidGuide] = useState(false);
  const [isTestingMacroDroid, setIsTestingMacroDroid] = useState(false);
  const [macroDroidFeedback, setMacroDroidFeedback] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setUserName(settings.googleChatUserName);
    setDailyAllowance(settings.dailyAllowanceMinutes);
    setWarningMinutes(settings.warningMinutesBeforeEnd);
    setResetHour(settings.resetHour);
    setSoundAlerts(settings.soundAlertsEnabled);
    setAlarmVolume(settings.alarmVolume ?? 80);
    setAlarmSoundPreset(settings.alarmSoundPreset ?? 'classic');
    setGoogleSheetsUrl(settings.googleSheetsUrl || '');
    setOneSignalEnabled(settings.oneSignalEnabled !== false);
    setOneSignalAppId(settings.oneSignalAppId || '');
    setOneSignalProxyUrl(settings.oneSignalProxyUrl || '');
    setMacroDroidEnabled(Boolean(settings.macroDroidEnabled));
    setMacroDroidStartUrl(settings.macroDroidStartUrl || '');
    setMacroDroidStopUrl(settings.macroDroidStopUrl || '');
    setShowMacroDroidPanel(Boolean(settings.macroDroidEnabled));
  }, [isOpen, settings.googleChatUserName, settings.dailyAllowanceMinutes, settings.warningMinutesBeforeEnd, settings.resetHour, settings.soundAlertsEnabled, settings.alarmVolume, settings.alarmSoundPreset, settings.googleSheetsUrl, settings.oneSignalEnabled, settings.oneSignalAppId, settings.oneSignalProxyUrl, settings.macroDroidEnabled, settings.macroDroidStartUrl, settings.macroDroidStopUrl]);

  const handleTestGoogleChat = async () => {
    setIsTestingWebhook(true);
    setTestWebhookResult(null);
    try {
      const log = await testWebhook();
      setTestWebhookResult({
        status: log.status,
        message: log.message,
      });
    } catch (err: any) {
      setTestWebhookResult({
        status: 'error',
        message: err?.message || 'Błąd wysyłania testu na czat',
      });
    } finally {
      setIsTestingWebhook(false);
    }
  };

  const handleTestGoogleSheets = async () => {
    setIsTestingSheets(true);
    setTestSheetsResult(null);
    try {
      const urlToTest = googleSheetsUrl.trim();
      const res = await testGoogleSheets(urlToTest);
      if (res.correctedUrl) {
        setGoogleSheetsUrl(res.correctedUrl);
      }
      setTestSheetsResult(res);
    } catch (err: any) {
      setTestSheetsResult({ success: false, message: err?.message || 'Błąd testowania połączenia z Arkuszem.' });
    } finally {
      setIsTestingSheets(false);
    }
  };

  const handleSyncFromSheets = async () => {
    if (googleSheetsUrl.trim() !== settings.googleSheetsUrl) {
      updateSettings({ googleSheetsUrl: googleSheetsUrl.trim() });
    }
    await syncFromGoogleSheets(true);
  };

  const handleEnableOneSignal = async () => {
    setOneSignalFeedback(null);
    const effectiveAppId = isAdmin ? oneSignalAppId.trim() : (settings.oneSignalAppId || '').trim();
    const effectiveProxy = isAdmin
      ? (oneSignalProxyUrl.trim() || googleSheetsUrl.trim())
      : ((settings.oneSignalProxyUrl || settings.googleSheetsUrl || '').trim());
    const res = await enableOneSignalPush(effectiveAppId, effectiveProxy);
    if (res.success && !oneSignalEnabled) {
      setOneSignalEnabled(true);
      updateSettings({ oneSignalEnabled: true });
    }
    setOneSignalFeedback(res);
  };

  const handleCheckOneSignal = async () => {
    setOneSignalFeedback(null);
    const effectiveProxy = oneSignalProxyUrl.trim() || googleSheetsUrl.trim();
    updateSettings({
      oneSignalAppId: oneSignalAppId.trim(),
      oneSignalProxyUrl: oneSignalProxyUrl.trim(),
      oneSignalEnabled,
      ...(googleSheetsUrl.trim() !== (settings.googleSheetsUrl || '') ? { googleSheetsUrl: googleSheetsUrl.trim() } : {}),
    });
    const status = await refreshOneSignalStatus(oneSignalAppId.trim(), effectiveProxy);
    if (status.appId && !oneSignalAppId.trim()) {
      setOneSignalAppId(status.appId);
    }
    if (status.optedIn && status.backendConfigured) {
      const modeLabel =
        status.backendMode === 'apps_script'
          ? 'Google Apps Script'
          : status.backendMode === 'proxy'
          ? 'Proxy'
          : 'Serwer aplikacji';
      setOneSignalFeedback({
        success: true,
        message: `Gotowe! Telefon jest zarejestrowany (${modeLabel}). Możesz teraz przetestować Push za 5s!`,
      });
    } else if (!status.backendConfigured) {
      setOneSignalFeedback({
        success: false,
        message:
          status.error ||
          'Nie wykryto jeszcze połączenia ze skryptem Google Apps Script. Wklej nowy kod w Apps Script, dodaj właściwości ONESIGNAL_APP_ID i ONESIGNAL_REST_API_KEY i opublikuj Nową wersję.',
      });
    } else if (!status.optedIn) {
      setOneSignalFeedback({
        success: false,
        message: 'Połączenie ze skryptem Google działa! Teraz kliknij „Włącz Push na telefonie”, aby zapisać ten telefon.',
      });
    }
  };

  const handleTestOneSignalDelayed = async () => {
    setOneSignalFeedback(null);
    const effectiveAppId = isAdmin ? oneSignalAppId.trim() : (settings.oneSignalAppId || '').trim();
    const effectiveProxy = isAdmin
      ? (oneSignalProxyUrl.trim() || googleSheetsUrl.trim())
      : ((settings.oneSignalProxyUrl || settings.googleSheetsUrl || '').trim());
    const res = await sendTestOneSignalPush(5, effectiveAppId, effectiveProxy);
    setOneSignalFeedback(res);
  };

  const [saveSuccess, setSaveSuccess] = useState(false);

  if (!isOpen) return null;

  const handleTestMacroDroid = async (type: 'start' | 'stop') => {
    setIsTestingMacroDroid(true);
    setMacroDroidFeedback(null);
    try {
      const res = await testMacroDroidWebhook({
        type,
        startUrl: macroDroidStartUrl.trim(),
        stopUrl: macroDroidStopUrl.trim(),
        userName: userName.trim() || 'Pracownik',
      });
      setMacroDroidFeedback(res);
    } finally {
      setIsTestingMacroDroid(false);
    }
  };

  const handleSaveAll = () => {
    if (!isAdmin) {
      updateSettings({
        googleChatUserName: userName.trim() || 'Pracownik',
        oneSignalEnabled,
        soundAlertsEnabled: soundAlerts,
        alarmVolume: Number(alarmVolume),
        alarmSoundPreset,
        macroDroidEnabled,
        macroDroidStartUrl: macroDroidStartUrl.trim(),
        macroDroidStopUrl: macroDroidStopUrl.trim(),
      });
    } else {
      updateSettings({
        googleChatUserName: userName.trim() || 'Pracownik',
        dailyAllowanceMinutes: Number(dailyAllowance) || 30,
        warningMinutesBeforeEnd: Number(warningMinutes) || 3,
        resetHour: resetHour || '00:00',
        soundAlertsEnabled: soundAlerts,
        alarmVolume: Number(alarmVolume),
        alarmSoundPreset,
        browserNotificationsEnabled: false,
        vibrateEnabled,
        vibrationIntensity,
        countdownVibrationEnabled,
        vibrateOnlyWhenScreenLocked,
        countdownVibrationIntervalMinutes: Number(countdownVibrationIntervalMinutes) || 1,
        simpleChatMessages,
        startMessageText: startMessageText.trim() || 'start',
        stopMessageText: stopMessageText.trim() || 'stop',
        includeNameInSimpleMessage,
        notificationBarControlsEnabled: false,
        keepScreenAwakeDuringBreak: keepScreenAwake,
        pocketLockEnabled: false,
        appBadgeEnabled,
        autoAddToCalendar,
        googleSheetsUrl: googleSheetsUrl.trim(),
        oneSignalEnabled,
        oneSignalAppId: oneSignalAppId.trim(),
        oneSignalProxyUrl: oneSignalProxyUrl.trim(),
        macroDroidEnabled,
        macroDroidStartUrl: macroDroidStartUrl.trim(),
        macroDroidStopUrl: macroDroidStopUrl.trim(),
      });
    }

    setSaveSuccess(true);
    setTimeout(() => {
      setSaveSuccess(false);
      onClose();
    }, 600);
  };

  const handleExport = () => {
    const json = exportDataJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `przerwapro_kopia_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const success = importDataJSON(content);
      if (success) {
        onClose();
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl relative text-slate-200 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>Ustawienia PrzerwaPro</span>
                {isAdmin && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    Admin
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-400">
                {isAdmin
                  ? 'Pełne ustawienia administratora, Arkusz Google i Push'
                  : 'Twoje imię, konto Google i powiadomienia Push'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto py-4 space-y-5 text-xs flex-1 pr-1">
          {/* Section A: Twoje imię (widoczne dla każdego użytkownika) */}
          <div className="p-4 rounded-2xl bg-slate-800/50 border border-slate-700/80 space-y-2.5 shadow-lg">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white">Twoje imię</h4>
                <p className="text-[10px] text-slate-400">
                  Podpis widoczny przy Twoich przerwach w zespole
                </p>
              </div>
            </div>

            <div className="relative pt-0.5">
              <User className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="np. Arek"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-white text-sm font-medium focus:outline-none focus:border-amber-500 placeholder:text-slate-600"
              />
            </div>
          </div>

          {/* Section B: Konto Google (Logowanie i kopia zapasowa) */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-950/40 via-slate-900 to-slate-900 border border-blue-500/30 space-y-3 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold shrink-0">
                  <Cloud className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                    Konto Google
                    <span className="text-[9px] bg-blue-500/20 text-blue-300 px-1.5 py-0.5 rounded-full font-normal border border-blue-500/30">
                      Kopia w chmurze
                    </span>
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    Zaloguj się, aby chronić swoją historię przerw na Dysku Google
                  </p>
                </div>
              </div>

              {googleUser ? (
                <button
                  type="button"
                  onClick={signOutGoogle}
                  className="text-[10px] text-slate-400 hover:text-rose-400 transition underline cursor-pointer shrink-0"
                >
                  Wyloguj
                </button>
              ) : null}
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-[11px] space-y-2 animate-in fade-in">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-rose-300 block">Problem z logowaniem:</span>
                      <p className="leading-relaxed mt-0.5 text-rose-200">{authError}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearAuthError}
                    className="text-rose-400 hover:text-white p-1"
                    title="Zamknij powiadomienie"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="pt-1.5 border-t border-rose-500/20 text-[10px] text-slate-300 space-y-1.5">
                  {authError.includes('Autoryzowane domeny') ? (
                    <div className="space-y-1.5">
                      <p className="font-semibold text-amber-300">Jednorazowa akcja w Firebase:</p>
                      <a
                        href="https://console.firebase.google.com/project/kingsgroomer-1272/authentication/settings"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition shadow-sm"
                      >
                        <span>Otwórz Autoryzowane Domeny w Firebase</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <p className="text-slate-300 pt-1">
                        Dodaj domenę: <strong className="text-white font-mono bg-slate-950 px-1.5 py-0.5 rounded border border-slate-700">balucharek-web.github.io</strong>
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="font-semibold text-amber-300">Profil służbowy Androida:</p>
                      <p>
                        Profil służbowy może blokować logowanie prywatnym kontem Google. Otwórz aplikację w <strong>prywatnym profilu Chrome</strong>.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {googleUser ? (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                  <div className="flex items-center gap-2 min-w-0">
                    {googleUser.photoURL ? (
                      <img src={googleUser.photoURL} alt="" className="w-7 h-7 rounded-full border border-slate-700 shrink-0" />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                        {googleUser.displayName?.[0] || 'G'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-200 leading-tight truncate">
                        {googleUser.displayName || 'Konto Google'}
                      </div>
                      <div className="text-[10px] text-slate-400 leading-tight truncate">
                        {googleUser.email}
                      </div>
                    </div>
                  </div>

                  <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1 shrink-0 ml-2">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Połączono
                  </span>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-slate-400">
                    {lastGoogleSyncTime ? `Ostatnia kopia: ${lastGoogleSyncTime}` : 'Synchronizacja automatyczna aktywna'}
                  </span>
                  <button
                    type="button"
                    onClick={manualGoogleSync}
                    disabled={isGoogleSyncing}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/30 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className={`w-3 h-3 ${isGoogleSyncing ? 'animate-spin' : ''}`} />
                    <span>{isGoogleSyncing ? 'Zapisuję...' : 'Synchronizuj'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    await signInGoogle();
                  }}
                  disabled={isGoogleSyncing}
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs flex items-center justify-center gap-2.5 shadow-md transition cursor-pointer active:scale-95 disabled:opacity-50"
                >
                  <svg className="w-4 h-4" viewBox="0 0 48 48">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  <span>{isGoogleSyncing ? 'Logowanie...' : 'Zaloguj przez Google'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Section C: Powiadomienia Push (Prosta wersja dla użytkowników) */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-violet-950/40 via-slate-900 to-slate-900 border border-violet-500/30 space-y-3 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-violet-500/20 text-violet-400 flex items-center justify-center font-bold shrink-0">
                  <Bell className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                    Powiadomienia Push
                    <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold border ${
                      oneSignalStatus.optedIn && oneSignalEnabled
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {oneSignalStatus.optedIn && oneSignalEnabled ? 'Włączone' : 'Wyłączone'}
                    </span>
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    Przypomnienia z dźwiękiem o końcu przerwy nawet na zablokowanym telefonie
                  </p>
                </div>
              </div>

              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={oneSignalEnabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setOneSignalEnabled(checked);
                    updateSettings({ oneSignalEnabled: checked });
                  }}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-violet-500"></div>
              </label>
            </div>

            <div className="space-y-2.5">
              {/* Prosty status urządzenia */}
              <div className="flex items-center gap-2 text-[11px] text-slate-300 bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2">
                <span className={`w-2 h-2 rounded-full shrink-0 ${oneSignalStatus.optedIn ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <span>
                  Ten telefon:{' '}
                  <strong className={oneSignalStatus.optedIn ? 'text-emerald-300' : 'text-amber-300'}>
                    {oneSignalStatus.optedIn ? 'Gotowy do odbioru powiadomień' : 'Wymaga włączenia poniżej'}
                  </strong>
                </span>
              </div>

              {/* Proste przyciski dla każdego użytkownika */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleEnableOneSignal}
                  disabled={isOneSignalBusy}
                  className="py-2.5 px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 active:scale-95 shadow-sm"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>{oneSignalStatus.optedIn ? 'Odśwież powiadomienia' : 'Włącz powiadomienia Push'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleTestOneSignalDelayed}
                  disabled={isOneSignalBusy || !oneSignalStatus.optedIn}
                  className="py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40 active:scale-95"
                  title="Wyśle prawdziwe powiadomienie za 5 sekund — kliknij i zminimalizuj aplikację"
                >
                  <Send className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Test Push za 5s</span>
                </button>
              </div>

              {oneSignalFeedback && (
                <div className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 animate-in fade-in ${
                  oneSignalFeedback.success
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                }`}>
                  {oneSignalFeedback.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <p className="text-[11px] leading-relaxed whitespace-pre-line">{oneSignalFeedback.message}</p>
                </div>
              )}

              {oneSignalStatus.optedIn && !isAdmin && (
                <p className="text-[10px] text-slate-400 leading-relaxed">
                  Wskazówka: gdy przyjdzie powiadomienie, przytrzymaj je palcem → <em>Ustawienia</em> → <em>Dźwięk</em>, aby ustawić głośny dzwonek w telefonie.
                </p>
              )}
            </div>
          </div>

          {/* Section D: Dźwięk alarmu w aplikacji (widoczne dla każdego użytkownika) */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-950/30 via-slate-900 to-slate-900 border border-amber-500/30 space-y-3 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                  {soundAlerts && alarmVolume > 0 ? (
                    <Volume2 className="w-4 h-4" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-400" />
                  )}
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Dźwięk alarmu w aplikacji</h4>
                  <p className="text-[10px] text-slate-400">
                    Wybierz sygnał ostrzegawczy (3 min i koniec przerwy) — kliknij, aby odsłuchać
                  </p>
                </div>
              </div>

              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={soundAlerts}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSoundAlerts(checked);
                    updateSettings({ soundAlertsEnabled: checked });
                  }}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>

            {soundAlerts && (
              <div className="space-y-3 pt-1">
                {/* 6 selectable alarm presets */}
                <div className="grid grid-cols-2 gap-2">
                  {ALARM_SOUND_PRESETS.map((sound) => {
                    const isSelected = alarmSoundPreset === sound.id;
                    return (
                      <button
                        key={sound.id}
                        type="button"
                        onClick={() => {
                          setAlarmSoundPreset(sound.id);
                          updateSettings({ alarmSoundPreset: sound.id });
                          testSoundAlarm('warning', alarmVolume > 0 ? alarmVolume : 80, sound.id);
                        }}
                        className={`text-left p-2.5 rounded-xl border transition cursor-pointer active:scale-[0.98] ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-400/70 shadow-sm shadow-amber-500/10'
                            : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-[11px] font-bold leading-tight ${isSelected ? 'text-amber-300' : 'text-slate-200'}`}>
                            {sound.name}
                          </span>
                          {isSelected ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          ) : (
                            <Volume2 className="w-3 h-3 text-slate-500 shrink-0" />
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 block mt-0.5 leading-snug">
                          {sound.description}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Volume slider */}
                <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 font-medium flex items-center gap-1.5 text-[11px]">
                      {alarmVolume === 0 ? (
                        <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                      ) : alarmVolume < 50 ? (
                        <Volume1 className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span>Głośność</span>
                    </span>
                    <span className="text-amber-400 font-mono font-bold text-[11px]">
                      {alarmVolume}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <VolumeX className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={alarmVolume}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setAlarmVolume(val);
                        updateSettings({ alarmVolume: val });
                      }}
                      className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
                    />
                    <Volume2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  </div>
                </div>

                {/* Test warning vs final sound */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => testSoundAlarm('warning', alarmVolume, alarmSoundPreset)}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-semibold transition cursor-pointer active:scale-95"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Test 3 min</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => testSoundAlarm('final', alarmVolume, alarmSoundPreset)}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-rose-300 border border-slate-700 text-[11px] font-semibold transition cursor-pointer active:scale-95"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Test 0 min (koniec)</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Section E: MacroDroid (Sekundowy licznik na ekranie blokady + własne dźwięki MP3) */}
          <div className="rounded-2xl bg-gradient-to-br from-cyan-950/35 via-slate-900 to-slate-900 border border-cyan-500/30 shadow-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setShowMacroDroidPanel((prev) => !prev)}
              className="w-full p-4 flex items-center justify-between gap-2 text-left hover:bg-cyan-500/5 transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center shrink-0">
                  <Zap className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                    <span>MacroDroid — sekundowy licznik</span>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold border ${
                      macroDroidEnabled && macroDroidStartUrl.trim()
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {macroDroidEnabled && macroDroidStartUrl.trim() ? 'Połączono' : 'Opcjonalne'}
                    </span>
                  </h4>
                  <p className="text-[10px] text-slate-400 truncate">
                    Stoper na ekranie blokady i własne dźwięki MP3 przez aplikację MacroDroid
                  </p>
                </div>
              </div>
              {showMacroDroidPanel ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>

            {showMacroDroidPanel && (
              <div className="px-4 pb-4 space-y-3 border-t border-cyan-500/15 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-200">
                    Wysyłaj START i STOP do mojego MacroDroida
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={macroDroidEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setMacroDroidEnabled(checked);
                        updateSettings({ macroDroidEnabled: checked });
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-cyan-500"></div>
                  </label>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1 text-[11px]">
                    Link Webhook MacroDroid (START)
                  </label>
                  <input
                    type="url"
                    placeholder="https://trigger.macrodroid.com/TWOJ-ID/start"
                    value={macroDroidStartUrl}
                    onChange={(e) => setMacroDroidStartUrl(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs font-mono focus:outline-none focus:border-cyan-500 placeholder:text-slate-600"
                  />
                  {macroDroidStartUrl.trim() && (
                    <p className="text-[10px] text-cyan-300/90 mt-1 font-mono break-all">
                      STOP wyśle automatycznie na: {resolveMacroDroidStopUrl(macroDroidStartUrl, macroDroidStopUrl) || '—'}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-slate-400 font-medium mb-1 text-[10px]">
                    Inny link dla STOP <span className="text-slate-500">(zostaw puste, jeśli używasz końcówki /start i /stop)</span>
                  </label>
                  <input
                    type="url"
                    placeholder="https://trigger.macrodroid.com/TWOJ-ID/stop"
                    value={macroDroidStopUrl}
                    onChange={(e) => setMacroDroidStopUrl(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-slate-200 text-[11px] font-mono focus:outline-none focus:border-cyan-500 placeholder:text-slate-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleTestMacroDroid('start')}
                    disabled={isTestingMacroDroid || !macroDroidStartUrl.trim()}
                    className="py-2 px-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40 active:scale-95"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Test START (15s)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTestMacroDroid('stop')}
                    disabled={isTestingMacroDroid || !macroDroidStartUrl.trim()}
                    className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40 active:scale-95"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
                    <span>Test STOP</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowMacroDroidGuide((prev) => !prev)}
                    className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                  >
                    <Info className="w-3.5 h-3.5 text-amber-400" />
                    <span>{showMacroDroidGuide ? 'Ukryj instrukcję' : 'Jak ustawić?'}</span>
                  </button>
                </div>

                {macroDroidFeedback && (
                  <div className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 animate-in fade-in ${
                    macroDroidFeedback.success
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                      : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                  }`}>
                    {macroDroidFeedback.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <p className="text-[11px] leading-relaxed">{macroDroidFeedback.message}</p>
                  </div>
                )}

                {showMacroDroidGuide && (
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 text-[11px] text-slate-300 animate-in fade-in">
                    <h5 className="font-bold text-white flex items-center gap-1.5 text-xs">
                      <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                      Konfiguracja MacroDroid w 2 minuty (2 proste makra):
                    </h5>
                    <div className="space-y-2">
                      <div className="p-2 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1">
                        <p className="font-bold text-cyan-300">Makro 1: „Przerwa START”</p>
                        <ol className="list-decimal pl-4 space-y-1 text-slate-300">
                          <li><strong>Wyzwalacz (Czerwony +):</strong> Łączność → <strong>Webhook (Url)</strong> → wpisz identyfikator <code className="text-amber-300">start</code> i skopiuj cały link (wklej go wyżej!).</li>
                          <li><strong>Zmienne lokalne (na dole makra):</strong> dodaj liczby <code className="text-cyan-300">seconds</code>, <code className="text-cyan-300">warningSeconds</code>, <code className="text-cyan-300">finalDelaySeconds</code> oraz tekst <code className="text-cyan-300">returnTime</code> (MacroDroid sam je wypełni z linku!).</li>
                          <li><strong>Akcja 1 (Niebieski +):</strong> Powiadomienie → <strong>Wyświetl powiadomienie</strong> (lub <strong>Stoper / Minutnik</strong> w aplikacji Zegar: ustaw czas <code className="text-cyan-300">[lv=seconds]</code> s → daje sekundowy licznik na ekranie blokady!).</li>
                          <li><strong>Akcja 2 (Ostrzeżenie 3 min):</strong> <em>Poczekaj przed następną akcją</em> <code className="text-cyan-300">[lv=warningSeconds]</code> s → <strong>Odtwórz/Zatrzymaj dźwięk</strong> (wybierz Dzwonek nr 1).</li>
                          <li><strong>Akcja 3 (Koniec 0 min):</strong> <em>Poczekaj przed następną akcją</em> <code className="text-cyan-300">[lv=finalDelaySeconds]</code> s → <strong>Ekran włączony</strong> + <strong>Odtwórz dźwięk</strong> (wybierz głośny Alarm nr 2!).</li>
                        </ol>
                      </div>

                      <div className="p-2 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1">
                        <p className="font-bold text-rose-300">Makro 2: „Przerwa STOP”</p>
                        <ol className="list-decimal pl-4 space-y-1 text-slate-300">
                          <li><strong>Wyzwalacz (Czerwony +):</strong> Łączność → <strong>Webhook (Url)</strong> → wpisz identyfikator <code className="text-amber-300">stop</code> (PrzerwaPro sama podmieni <code>/start</code> na <code>/stop</code>!).</li>
                          <li><strong>Akcja 1 (Niebieski +):</strong> Akcje MacroDroid → <strong>Anuluj akcje makra</strong> → wybierz <em>„Przerwa START”</em> (od razu kasuje odliczanie i alarmy).</li>
                          <li><strong>Akcja 2:</strong> Powiadomienie → <strong>Wyczyść powiadomienia</strong> (lub zatrzymaj minutnik).</li>
                        </ol>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ===================================================================== */}
          {/* PANEL ADMINISTRATORA — widoczny wyłącznie dla baluch.arek@gmail.com   */}
          {/* ===================================================================== */}
          {isAdmin && (
            <div className="space-y-6 pt-3 border-t border-amber-500/30">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="text-[11px]">
                  <span className="font-bold text-amber-300">Panel administratora</span>
                  <span className="text-slate-400 ml-1.5">({ADMIN_EMAIL})</span>
                </div>
              </div>

              {/* Admin Section 1: Google Sheets Integration */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-900 border border-emerald-500/30 space-y-3 shadow-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                        Arkusz Google (Wspólna baza przerw sektora)
                        <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded-full font-normal border border-emerald-500/30">
                          Zapis + Pobieranie
                        </span>
                      </h4>
                      <p className="text-[10px] text-slate-400">
                        Zakładki z miesiącami, osobne kolumny dla każdego pracownika i auto-synchronizacja
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <div>
                    <label className="block text-slate-300 font-medium mb-1 text-xs">
                      Adres aplikacji internetowej Google Apps Script (Web App URL)
                    </label>
                    <div className="relative">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-400 absolute left-3 top-2.5" />
                      <input
                        type="url"
                        placeholder="https://script.google.com/macros/s/.../exec"
                        value={googleSheetsUrl}
                        onChange={(e) => setGoogleSheetsUrl(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white text-xs font-mono focus:outline-none focus:border-emerald-500 placeholder:text-slate-600"
                      />
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">
                      Adres skryptu z Twojego prywatnego Arkusza Google. Niewykorzystywane przez inne sektory – każdy sektor ma swój własny arkusz.
                    </p>
                  </div>

                  {/* Akcje: Testuj, Pobierz z Arkusza, Instrukcja */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleTestGoogleSheets}
                      disabled={isTestingSheets || !googleSheetsUrl.trim()}
                      className="py-2 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 active:scale-95"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isTestingSheets ? 'animate-spin' : ''}`} />
                      <span>{isTestingSheets ? 'Testuję...' : 'Przetestuj Arkusz'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSyncFromSheets}
                      disabled={isSheetsSyncing || !googleSheetsUrl.trim()}
                      className="py-2 px-2.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 active:scale-95"
                      title="Pobierz historię przerw z Arkusza do tej aplikacji"
                    >
                      <Download className={`w-3.5 h-3.5 text-blue-400 ${isSheetsSyncing ? 'animate-bounce' : ''}`} />
                      <span>{isSheetsSyncing ? 'Pobieram...' : 'Pobierz historię'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowSheetsGuide(!showSheetsGuide)}
                      className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                    >
                      <Info className="w-3.5 h-3.5 text-amber-400" />
                      <span>{showSheetsGuide ? 'Ukryj instrukcję' : 'Instrukcja & Kod'}</span>
                    </button>
                  </div>

                  {/* Statusy testu i synchronizacji */}
                  {testSheetsResult && (
                    <div className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 animate-in fade-in ${
                      testSheetsResult.success
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                        : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                    }`}>
                      {testSheetsResult.success ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-0.5">
                        <p className="font-bold">
                          {testSheetsResult.success ? 'Połączenie z Arkuszem działa!' : 'Błąd połączenia'}
                        </p>
                        <p className="text-[11px] opacity-90 leading-relaxed whitespace-pre-line">{testSheetsResult.message}</p>
                        {testSheetsResult.message?.includes('ADEO') && googleSheetsUrl && (
                          <div className="pt-2">
                            <a
                              href={`${googleSheetsUrl.trim().replace(/\/+$/, '')}${googleSheetsUrl.includes('?') ? '&' : '?'}action=ping`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[11px] font-bold transition"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Otwórz skrypt w nowej karcie (autoryzacja sesji ADEO)</span>
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {sheetsSyncStatus.message && !testSheetsResult && (
                    <div className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 animate-in fade-in ${
                      sheetsSyncStatus.status === 'success'
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                        : sheetsSyncStatus.status === 'error'
                        ? 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                        : 'bg-blue-500/15 border-blue-500/30 text-blue-200'
                    }`}>
                      {sheetsSyncStatus.status === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : sheetsSyncStatus.status === 'error' ? (
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      ) : (
                        <RefreshCw className="w-4 h-4 text-blue-400 animate-spin shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-0.5">
                        <p className="text-[11px] leading-relaxed whitespace-pre-line">{sheetsSyncStatus.message}</p>
                        {lastSheetsSyncTime && (
                          <p className="text-[10px] text-slate-400">Ostatnia synchronizacja: {lastSheetsSyncTime}</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Rozwijana instrukcja i kod skryptu do wklejenia w Arkuszu Google */}
                  {showSheetsGuide && (
                    <div className="mt-2 p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs text-slate-300 animate-in fade-in">
                      <h5 className="font-bold text-white flex items-center gap-1.5 text-xs">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        Jak uruchomić w 2 minuty na swoim prywatnym koncie Google:
                      </h5>
                      <ol className="list-decimal pl-4 space-y-1.5 text-[11px] text-slate-300">
                        <li>Otwórz <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className="text-emerald-400 underline font-semibold">sheets.new</a> na swoim prywatnym Dysku Google i nazwij plik np. <em>„Przerwy Sektor”</em>.</li>
                        <li>W menu górnym Arkusza kliknij: <strong>Rozszerzenia → Apps Script</strong>.</li>
                        <li>Skasuj kod, który tam jest i wklej poniższy skrypt.</li>
                        <li>Kliknij ikonę dyskietki (Zapisz), a następnie niebieski przycisk <strong>Wdróż → Nowe wdrożenie</strong>.</li>
                        <li>Wybierz typ <strong>Aplikacja internetowa (Web app)</strong> i ustaw:
                          <ul className="list-disc pl-4 mt-1 text-slate-400">
                            <li>Wykonaj jako: <strong>Ja</strong></li>
                            <li>Kto ma dostęp: <strong className="text-emerald-300">Każdy (Anyone)</strong> <span className="text-[10px]">(dzięki temu koledzy z sektora nie muszą się logować!)</span></li>
                          </ul>
                        </li>
                        <li>Kliknij <strong>Wdróż</strong>, zaakceptuj uprawnienia i skopiuj <strong>Adres URL aplikacji internetowej</strong> (z końcówką <code>/exec</code>).</li>
                        <li>Wklej ten link w polu powyżej. Gotowe!</li>
                      </ol>

                      <div className="pt-1">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-slate-400">Kod skryptu Google Apps Script:</span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await fetch('./google-apps-script.js');
                                const text = await res.text();
                                await navigator.clipboard.writeText(text);
                                setCopiedScript(true);
                                setTimeout(() => setCopiedScript(false), 2500);
                              } catch {
                                setCopiedScript(false);
                              }
                            }}
                            className="py-1 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] flex items-center gap-1 transition cursor-pointer shadow-sm active:scale-95"
                          >
                            {copiedScript ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedScript ? '✓ Skopiowano do schowka!' : 'Kopiuj cały kod skryptu'}</span>
                          </button>
                        </div>
                        <p className="text-[10px] text-slate-500">
                          Plik ze skryptem możesz też pobrać bezpośrednio: <a href="./google-apps-script.js" download="google-apps-script.js" className="text-emerald-400 underline">pobierz google-apps-script.js</a>
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Admin Section 2: Konfiguracja techniczna OneSignal */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-violet-950/30 via-slate-900 to-slate-900 border border-violet-500/30 space-y-3 shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-violet-500/20 text-violet-400 flex items-center justify-center font-bold shrink-0">
                      <Bell className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                        Konfiguracja Push (OneSignal — Admin)
                        <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold border ${
                          oneSignalStatus.optedIn && oneSignalStatus.backendConfigured
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-violet-500/20 text-violet-300 border-violet-500/30'
                        }`}>
                          {oneSignalStatus.optedIn && oneSignalStatus.backendConfigured ? 'Aktywne w tle' : 'Konfiguracja'}
                        </span>
                      </h4>
                      <p className="text-[10px] text-slate-400">
                        Klucze, adres skryptu i diagnostyka połączenia OneSignal
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {googleSheetsUrl.trim() && !oneSignalProxyUrl.trim() && (
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        Używa automatycznie Twojego skryptu <strong>Google Apps Script</strong> z sekcji Arkusz Google.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2">
                    <div>
                      <label className="block text-slate-300 font-medium mb-1 text-[11px]">
                        OneSignal App ID <span className="text-slate-500 font-normal">(opcjonalnie — pobiera się sam ze skryptu Google)</span>
                      </label>
                      <input
                        type="text"
                        placeholder={oneSignalStatus.appId || 'np. 12345678-abcd-4ef0-9123-456789abcdef'}
                        value={oneSignalAppId}
                        onChange={(e) => setOneSignalAppId(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs font-mono focus:outline-none focus:border-violet-500 placeholder:text-slate-600"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-300 font-medium mb-1 text-[11px]">
                        Adres skryptu Google Apps Script{' '}
                        <span className="text-slate-500 font-normal">
                          {googleSheetsUrl.trim() ? '(zostaw puste, jeśli używasz skryptu z Arkusza wyżej)' : '(adres /exec z Apps Script)'}
                        </span>
                      </label>
                      <input
                        type="url"
                        placeholder={googleSheetsUrl.trim() || 'https://script.google.com/macros/s/.../exec'}
                        value={oneSignalProxyUrl}
                        onChange={(e) => setOneSignalProxyUrl(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs font-mono focus:outline-none focus:border-violet-500 placeholder:text-slate-600"
                      />
                      <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">
                        Tajny klucz REST API z OneSignal zapisujesz wyłącznie w Ustawieniach projektu Google Apps Script — nigdy nie jest widoczny w przeglądarce.
                      </p>
                    </div>
                  </div>

                  {/* Diagnostyka połączenia */}
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-300 bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2">
                    <span className="flex items-center gap-1">
                      <span className={`w-2 h-2 rounded-full ${oneSignalStatus.backendConfigured ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                      Połączenie Push:{' '}
                      <strong>
                        {oneSignalStatus.backendConfigured
                          ? oneSignalStatus.backendMode === 'apps_script'
                            ? 'Google Apps Script OK'
                            : oneSignalStatus.backendMode === 'proxy'
                            ? 'Proxy OK'
                            : 'Serwer OK'
                          : 'Brak połączenia'}
                      </strong>
                    </span>
                    <span className="text-slate-600">•</span>
                    <span className="flex items-center gap-1">
                      <span className={`w-2 h-2 rounded-full ${oneSignalStatus.optedIn ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                      Ten telefon: <strong>{oneSignalStatus.optedIn ? 'Zarejestrowany' : 'Niezarejestrowany'}</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowOneSignalGuide(!showOneSignalGuide)}
                      className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                    >
                      <Info className="w-3.5 h-3.5 text-amber-400" />
                      <span>{showOneSignalGuide ? 'Ukryj instrukcję' : 'Instrukcja (1 konto)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCheckOneSignal}
                      disabled={isOneSignalBusy}
                      className="text-[11px] text-violet-300 hover:text-violet-200 underline cursor-pointer disabled:opacity-50"
                    >
                      {isOneSignalBusy ? 'Sprawdzam połączenie...' : 'Sprawdź połączenie ze skryptem Google'}
                    </button>
                  </div>

                  {showOneSignalGuide && (
                    <div className="mt-2 p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs text-slate-300 animate-in fade-in">
                      <h5 className="font-bold text-white flex items-center gap-1.5 text-xs">
                        <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                        Konfiguracja w 3 minuty (tylko 1 konto OneSignal + Twój Google Apps Script):
                      </h5>
                      <ol className="list-decimal pl-4 space-y-1.5 text-[11px] text-slate-300">
                        <li>
                          Załóż darmowe konto na{' '}
                          <a href="https://onesignal.com" target="_blank" rel="noopener noreferrer" className="text-violet-400 underline font-semibold">
                            onesignal.com
                          </a>{' '}
                          (możesz zalogować się przez Google) i utwórz aplikację typu <strong>Web</strong>.
                        </li>
                        <li>
                          W konfiguracji Web wpisz <strong>Site URL</strong>:{' '}
                          <code className="text-amber-300">https://balucharek-web.github.io</code>, a w sekcji <em>Advanced / Service workers</em> wpisz Path{' '}
                          <code>/przerwy/push/onesignal/</code>, Filename <code>OneSignalSDKWorker.js</code> i Scope <code>/przerwy/push/onesignal/app</code>.
                        </li>
                        <li>
                          W OneSignal wejdź w <strong>Settings → API keys &amp; IDs</strong> — stamtąd skopiujesz <strong>App ID</strong> oraz <strong>API Key</strong>.
                        </li>
                        <li>
                          Otwórz swój projekt <strong>Apps Script</strong> (w Arkuszu Google: <em>Rozszerzenia → Apps Script</em>, albo nowy na{' '}
                          <a href="https://script.new" target="_blank" rel="noopener noreferrer" className="text-emerald-400 underline font-semibold">
                            script.new
                          </a>
                          ):
                          <ul className="list-disc pl-4 mt-1 space-y-1 text-slate-400">
                            <li>Wklej najnowszy kod skryptu (przycisk poniżej) i zapisz dyskietką.</li>
                            <li>
                              Kliknij ikonę koła zębatego <strong>Ustawienia projektu</strong> (lewe menu) → zjedź na dół do <strong>Właściwości skryptu</strong> → dodaj dwie pozycje:
                              <br />
                              <code className="text-violet-300">ONESIGNAL_APP_ID</code> oraz <code className="text-violet-300">ONESIGNAL_REST_API_KEY</code> i kliknij <strong>Zapisz</strong>.
                            </li>
                            <li>
                              Kliknij <strong>Wdróż → Zarządzaj wdrożeniami → Ołówek → Wersja: Nowa wersja → Wdróż</strong> (albo <em>Nowe wdrożenie</em> z dostępem: <strong className="text-emerald-300">Każdy / Anyone</strong>) i zaakceptuj uprawnienie Google.
                            </li>
                          </ul>
                        </li>
                        <li>
                          Wróć tutaj, kliknij <strong>Sprawdź połączenie</strong> → <strong>Włącz powiadomienia Push</strong> → <strong>Test Push za 5s</strong> i od razu zminimalizuj aplikację!
                        </li>
                      </ol>

                      <div className="p-2 rounded-lg bg-violet-500/10 border border-violet-500/20 text-[10px] text-violet-200 leading-relaxed space-y-0.5">
                        <strong>4 prawdziwe powiadomienia Push podczas przerwy:</strong>
                        <div>1. <strong>START:</strong> godzina powrotu (np. <em>Powrót o 13:45</em>) — przychodzi po cichu (bez dzwonka) i znika po STOP!</div>
                        <div>2. <strong>Ostrzeżenie:</strong> 3 min przed końcem limitu</div>
                        <div>3. <strong>Koniec limitu:</strong> 0 min — czas wracać!</div>
                        <div>4. <strong>Przekroczenie +5 min:</strong> przypomnienie, jeśli zapomnisz kliknąć STOP (anulowane automatycznie po STOP)</div>
                      </div>

                      <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-200 leading-relaxed">
                        <strong>Głośny dźwięk na Androidzie:</strong> Gdy przyjdzie pierwsze powiadomienie Push, przytrzymaj je palcem → <em>Ustawienia</em> → <em>Dźwięk</em> i wybierz głośny dzwonek/alarm dla PrzerwaPro!
                      </div>

                      <div className="pt-1">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-slate-400">Aktualny kod Google Apps Script (Arkusz + Push):</span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await fetch('./google-apps-script.js');
                                const text = await res.text();
                                await navigator.clipboard.writeText(text);
                                setCopiedWorker(true);
                                setTimeout(() => setCopiedWorker(false), 2500);
                              } catch {
                                setCopiedWorker(false);
                              }
                            }}
                            className="py-1 px-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-bold text-[10px] flex items-center gap-1 transition cursor-pointer shadow-sm active:scale-95"
                          >
                            {copiedWorker ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedWorker ? '✓ Skopiowano skrypt!' : 'Kopiuj kod Apps Script'}</span>
                          </button>
                        </div>
                        <p className="text-[10px] text-slate-500">
                          Lub pobierz plik: <a href="./google-apps-script.js" download="google-apps-script.js" className="text-violet-400 underline">google-apps-script.js</a>
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Admin Section 3: Android Calendar Integration */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-900 border border-indigo-500/30 space-y-3 shadow-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center font-bold">
                      <CalendarPlus className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                        Kalendarz telefonu (Android Calendar)
                        <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded-full font-normal border border-emerald-500/30">
                          Zgodne z Leroy Merlin
                        </span>
                      </h4>
                      <p className="text-[10px] text-slate-400">
                        Zapisuje przerwy bezpośrednio w Twoim kalendarzu w telefonie
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoAddToCalendar}
                      onChange={(e) => {
                        setAutoAddToCalendar(e.target.checked);
                        updateSettings({ autoAddToCalendar: e.target.checked });
                      }}
                      className="rounded border-slate-700 text-indigo-500 focus:ring-0 w-4 h-4 bg-slate-800 mt-0.5"
                    />
                    <div>
                      <span className="text-slate-200 font-bold block text-xs">
                        Automatycznie otwieraj Kalendarz po kliknięciu STOP
                      </span>
                      <span className="text-slate-400 text-[10px] block mt-0.5 leading-relaxed">
                        Po zakończeniu przerwy telefon od razu otworzy systemowe okno Kalendarza z przygotowanymi godzinami i czasem trwania. Wystarczy kliknąć <em>Zapisz</em>.
                      </span>
                    </div>
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      const fakeStart = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
                      addBreakToAndroidCalendar({
                        id: 'test-cal-' + Date.now(),
                        startTime: fakeStart,
                        endTime: now.toISOString(),
                        durationSeconds: 900,
                        dayKey: now.toISOString().slice(0, 10),
                        note: 'Przerwa testowa w PrzerwaPro'
                      }, userName);
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>Przetestuj dodanie zdarzenia do Kalendarza</span>
                  </button>
                </div>
              </div>

              {/* Section 1: Limits and Reset */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-4 h-4" /> Limit czasu i reset dobowy
                </h4>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  Dzienny limit przerwy (minuty)
                </label>
                <input
                  type="number"
                  min="5"
                  max="180"
                  value={dailyAllowance}
                  onChange={(e) => setDailyAllowance(Number(e.target.value))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-amber-500"
                />
                <span className="text-[10px] text-slate-500">Domyślnie: 30 minut</span>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  Godzina resetu limitu
                </label>
                <input
                  type="time"
                  value={resetHour}
                  onChange={(e) => setResetHour(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-amber-500"
                />
                <span className="text-[10px] text-slate-500">Domyślnie północ (00:00)</span>
              </div>
            </div>

            <div className="bg-slate-800/40 p-3 rounded-xl border border-slate-800 text-[11px] text-slate-400">
              💡 <strong>Godzina resetu:</strong> Jeśli pracujesz na nocki (np. od 22:00 do 06:00), ustaw reset np. na <strong>06:00</strong> lub <strong>14:00</strong>, aby przerwy z całej nocnej zmiany liczyły się w jednym dniu.
            </div>
          </div>

          {/* Section 2: Audio Alert & Warning */}
          <div className="space-y-3 pt-2 border-t border-slate-800">
            <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <Bell className="w-4 h-4" /> Dźwiękowy alarm ostrzegawczy
            </h4>

            <div>
              <label className="block text-slate-300 font-medium mb-1">
                Alarm ile minut przed końcem czasu:
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min="1"
                  max="15"
                  value={warningMinutes}
                  onChange={(e) => setWarningMinutes(Number(e.target.value))}
                  className="w-24 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-amber-500"
                />
                <span className="text-slate-300">minuty przed końcem (wymagane: 3 min)</span>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              {/* Vibration Settings subsection */}
              <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/80 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={vibrateEnabled}
                      onChange={(e) => setVibrateEnabled(e.target.checked)}
                      className="rounded border-slate-700 text-amber-500 focus:ring-0 w-4 h-4 bg-slate-800"
                    />
                    <span className="text-amber-300 font-bold block text-xs flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4" /> Wibracje w otwartej aplikacji
                    </span>
                  </label>
                </div>

                {vibrateEnabled && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-700/60 pl-6 text-[11px]">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={countdownVibrationEnabled}
                        onChange={(e) => setCountdownVibrationEnabled(e.target.checked)}
                        className="rounded border-slate-700 text-amber-500 focus:ring-0 w-4 h-4 bg-slate-800 mt-0.5"
                      />
                      <div>
                        <span className="text-slate-200 font-semibold block text-xs">
                          Dyskretne impulsy wibracyjne w kieszeni podczas odliczania
                        </span>
                        <span className="text-slate-400 block mt-0.5">
                          Krótki impuls dotykowy informujący o upływie czasu przerwy bez konieczności patrzenia na ekran.
                        </span>
                      </div>
                    </label>

                    {countdownVibrationEnabled && (
                      <>
                        <label className="flex items-start gap-2.5 cursor-pointer pl-4 bg-amber-500/5 p-2 rounded-lg border border-amber-500/20">
                          <input
                            type="checkbox"
                            checked={vibrateOnlyWhenScreenLocked}
                            onChange={(e) => setVibrateOnlyWhenScreenLocked(e.target.checked)}
                            className="rounded border-slate-700 text-amber-500 focus:ring-0 w-4 h-4 bg-slate-800 mt-0.5"
                          />
                          <div>
                            <span className="text-amber-300 font-bold block text-xs">
                              Wibruj TYLKO gdy zablokujesz ekran telefonu
                            </span>
                            <span className="text-slate-300 block mt-0.5 text-[10px]">
                              Gdy patrzysz na ekran (telefon odblokowany), wibracje odliczania nie przeszkadzają. Włączają się automatycznie, gdy wygasisz ekran i schowasz telefon do kieszeni.
                            </span>
                          </div>
                        </label>

                        <div className="pl-4 pt-1 flex items-center justify-between">
                          <span className="text-slate-300 text-xs">Częstotliwość impulsu w kieszeni:</span>
                          <div className="flex gap-1.5">
                            {[
                              { val: 1, label: 'Co 1 min' },
                              { val: 2, label: 'Co 2 min' },
                              { val: 5, label: 'Co 5 min' },
                            ].map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={() => setCountdownVibrationIntervalMinutes(opt.val)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                  countdownVibrationIntervalMinutes === opt.val
                                    ? 'bg-amber-500 text-slate-950 font-bold'
                                    : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Wake Lock Setting */}
            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/80">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepScreenAwake}
                  onChange={(e) => setKeepScreenAwake(e.target.checked)}
                  className="rounded border-slate-700 text-amber-500 focus:ring-0 w-4 h-4 bg-slate-800 mt-0.5"
                />
                <div>
                  <span className="text-amber-300 font-bold block text-xs flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" /> Nie wygaszaj ekranu podczas trwania przerwy (Wake Lock)
                  </span>
                  <span className="text-slate-400 text-[11px] block mt-0.5">
                    Zapobiega samoczynnemu wygaszaniu ekranu przez system telefonu, gdy trwa przerwa (przydatne, gdy telefon stoi w podstawce na biurku).
                  </span>
                </div>
              </label>
            </div>



            {/* App Badging Setting */}
            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/80">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={appBadgeEnabled}
                  onChange={(e) => setAppBadgeEnabled(e.target.checked)}
                  className="rounded border-slate-700 text-amber-500 focus:ring-0 w-4 h-4 bg-slate-800 mt-0.5"
                />
                <div>
                  <span className="text-amber-300 font-bold block text-xs flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" /> Licznik minut na ikonie aplikacji (Pulpit Androida)
                  </span>
                  <span className="text-slate-400 text-[11px] block mt-0.5">
                    Wyświetla małą plakietkę z liczbą pozostałych minut przerwy bezpośrednio na ikonie aplikacji na pulpicie telefonu (App Badging API).
                  </span>
                </div>
              </label>
            </div>

            <p className="text-[10px] text-slate-500">
              Powiadomienia w tle i na ekranie blokady obsługiwane są wyłącznie przez prawdziwe powiadomienia Push (OneSignal) w sekcji powyżej.
            </p>
          </div>

          {/* Section 3: Google Chat Webhook */}
          <div className="space-y-3 pt-2 border-t border-slate-800">
            <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <Send className="w-4 h-4" /> Integracja Google Chat
            </h4>

            {/* Treść wiadomości na czacie */}
            <div className="bg-slate-800/60 p-3 rounded-xl border border-slate-700/80 space-y-2.5">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simpleChatMessages}
                  onChange={(e) => setSimpleChatMessages(e.target.checked)}
                  className="rounded border-slate-700 text-amber-500 focus:ring-0 w-4 h-4 bg-slate-800"
                />
                <span className="text-slate-200 font-semibold text-xs">
                  Wysyłaj proste wiadomości (słowa "start" i "stop")
                </span>
              </label>

              {simpleChatMessages ? (
                <div className="space-y-2.5 pt-1">
                  <label className="flex items-start gap-2.5 cursor-pointer pl-6">
                    <input
                      type="checkbox"
                      checked={includeNameInSimpleMessage}
                      onChange={(e) => setIncludeNameInSimpleMessage(e.target.checked)}
                      className="rounded border-slate-700 text-amber-500 focus:ring-0 w-4 h-4 bg-slate-800 mt-0.5"
                    />
                    <div>
                      <span className="text-slate-200 font-medium text-xs">
                        Dołączaj imię do wiadomości (np. "{userName.trim() || 'Arek'}: start")
                      </span>
                      <span className="text-slate-400 text-[10px] block mt-0.5">
                        Przydatne, gdy z kolegami w pracy używacie jednego wspólnego webhooka.
                      </span>
                    </div>
                  </label>

                  <div className="grid grid-cols-2 gap-2 pl-6">
                    <div>
                      <label className="block text-slate-400 text-[11px] mb-1">Słowo po Start:</label>
                      <input
                        type="text"
                        value={startMessageText}
                        onChange={(e) => setStartMessageText(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs focus:outline-none focus:border-amber-500"
                        placeholder="start"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 text-[11px] mb-1">Słowo po Stop:</label>
                      <input
                        type="text"
                        value={stopMessageText}
                        onChange={(e) => setStopMessageText(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs focus:outline-none focus:border-amber-500"
                        placeholder="stop"
                      />
                    </div>
                  </div>

                  {/* Podgląd na żywo */}
                  <div className="ml-6 bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 text-[11px] text-slate-300 space-y-1">
                    <span className="text-slate-400 block font-medium text-[10px]">Podgląd wiadomości na Google Chat:</span>
                    <div className="flex items-center gap-2">
                      <span className="text-emerald-400 font-mono">
                        ▶ Start: "{includeNameInSimpleMessage && userName.trim() ? `${userName.trim()}: ` : ''}${startMessageText.trim() || 'start'}"
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-rose-400 font-mono">
                        ⏹ Stop: "{includeNameInSimpleMessage && userName.trim() ? `${userName.trim()}: ` : ''}${stopMessageText.trim() || 'stop'}"
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 pl-6">
                  W trybie pełnym aplikacja wysyła sformatowaną wiadomość ze szczegółami, godziną i wyliczonym limitem.
                </p>
              )}
            </div>

            {/* Status połączenia z webhookiem i przycisk testowy */}
            <div className="space-y-2 pt-1">
              <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-300 flex items-center justify-between">
                <div className="flex items-center gap-2 truncate">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
                  <span className="truncate font-medium text-slate-200">
                    Wspólny webhook Leroy Merlin (pokój przerw)
                  </span>
                </div>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-mono shrink-0">
                  Aktywny ✓
                </span>
              </div>

              <button
                type="button"
                onClick={handleTestGoogleChat}
                disabled={isTestingWebhook}
                className="w-full py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 active:scale-[0.98]"
              >
                <Send className={`w-3.5 h-3.5 text-amber-400 ${isTestingWebhook ? 'animate-spin' : ''}`} />
                <span>{isTestingWebhook ? 'Wysyłanie testu na czat...' : '💬 Przetestuj wysłanie wiadomości na Google Chat'}</span>
              </button>

              {testWebhookResult && (
                <div className={`p-2.5 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in ${
                  testWebhookResult.status === 'success' 
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200' 
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                }`}>
                  {testWebhookResult.status === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <p className="font-bold">
                      {testWebhookResult.status === 'success' ? 'Sukces! Wiadomość wysłana na Google Chat' : 'Błąd dostarczenia'}
                    </p>
                    <p className="text-[11px] opacity-90 leading-relaxed">{testWebhookResult.message}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Section 4: Data Management & Backup */}
          <div className="space-y-3 pt-2 border-t border-slate-800">
            <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <Download className="w-4 h-4" /> Kopia zapasowa i reset danych
            </h4>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
              >
                <Download className="w-3.5 h-3.5 text-amber-400" />
                <span>Pobierz kopię JSON</span>
              </button>

              <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-blue-400" />
                <span>Wczytaj plik JSON</span>
                <input
                  type="file"
                  accept=".json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={async () => {
                  try {
                    if ('serviceWorker' in navigator) {
                      const registrations = await navigator.serviceWorker.getRegistrations();
                      for (const reg of registrations) {
                        await reg.unregister();
                      }
                    }
                    if ('caches' in window) {
                      const keys = await caches.keys();
                      for (const key of keys) {
                        await caches.delete(key);
                      }
                    }
                  } catch (e) {
                    // Ignore
                  }
                  const cleanUrl = window.location.origin + window.location.pathname;
                  window.location.replace(`${cleanUrl}?v=${Date.now()}`);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 transition text-xs font-semibold cursor-pointer"
                title="Wyczyść pamięć podręczną i załaduj najnowszą wersję aplikacji"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Wymuś aktualizację i odśwież aplikację</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (confirm('Wyczyścić przerwy tylko z dzisiejszego dnia?')) {
                    clearTodayBreaks();
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Resetuj dzisiejszy dzień</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (confirm('UWAGA: Czy na pewno chcesz usunąć całą historię przerw ze wszystkich miesięcy?')) {
                    clearAllHistory();
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Usuń całą historię</span>
              </button>
            </div>
          </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-slate-800 flex items-center justify-between shrink-0">
          <span className="text-xs text-slate-500">
            {saveSuccess ? (
              <span className="text-emerald-400 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Zapisano pomyślnie!
              </span>
            ) : (
              'Wszystkie dane zapisywane są w urządzeniu'
            )}
          </span>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition"
            >
              Anuluj
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold shadow-md shadow-amber-500/20 transition"
            >
              Zapisz ustawienia
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
