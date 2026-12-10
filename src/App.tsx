import React, { useState, useEffect } from 'react';
import { 
  Coffee, 
  Calendar as CalendarIcon, 
  Settings as SettingsIcon, 
  Layers, 
  Clock, 
  Minimize2, 
  CheckCircle2, 
  AlertCircle, 
  LayoutGrid,
  Share2,
  QrCode,
  RotateCcw,
  X,
  Smartphone,
  Download,
  ChevronRight,
  Cloud,
  CalendarPlus,
  Bell,
} from 'lucide-react';
import { BreakProvider, useBreaks } from './context/BreakContext';
import { MainBreakTracker } from './components/MainBreakTracker';
import { BreakCalendar } from './components/BreakCalendar';
import { SettingsModal } from './components/SettingsModal';
import { WidgetGuideModal } from './components/WidgetGuideModal';
import { ShareModal } from './components/ShareModal';
import { WelcomeOnboardingModal } from './components/WelcomeOnboardingModal';
import { FloatingMiniWidget } from './components/FloatingMiniWidget';
import { DedicatedWidgetView } from './components/DedicatedWidgetView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { formatTimeOnly } from './utils/dateUtils';

function AppContent() {
  const {
    settings,
    activeBreak,
    undoState,
    undoLastAction,
    dismissUndo,
    googleUser,
    isGoogleSyncing,
    signInGoogle,
    authError,
    addBreakToCalendar,
    oneSignalStatus,
    isOneSignalBusy,
    enableOneSignalPush,
  } = useBreaks();

  const [activeTab, setActiveTab] = useState<'tracker' | 'calendar'>('tracker');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isWidgetGuideOpen, setIsWidgetGuideOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isMiniMode, setIsMiniMode] = useState(false);
  const [pushBannerDismissed, setPushBannerDismissed] = useState(false);
  const [pushBannerMsg, setPushBannerMsg] = useState<string | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return localStorage.getItem('przerwapro_onboarding_done') === '1';
    } catch {
      return false;
    }
  });
  const [isDedicatedWidget, setIsDedicatedWidget] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'widget' || params.get('widget') === 'true';
  });

  const hasCustomName =
    Boolean(settings.googleChatUserName?.trim()) &&
    settings.googleChatUserName.trim().toLowerCase() !== 'pracownik';
  const showOnboarding = !isDedicatedWidget && !onboardingDismissed && !hasCustomName;

  const handleCompleteOnboarding = () => {
    setOnboardingDismissed(true);
    try {
      localStorage.setItem('przerwapro_onboarding_done', '1');
    } catch {
      // Ignore storage errors
    }
  };

  // Check URL parameters for tab navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'calendar') {
      setActiveTab('calendar');
    }
    if (params.get('mode') === 'widget' || params.get('widget') === 'true') {
      setIsDedicatedWidget(true);
    }
  }, []);

  // Handle Android Back Gesture / Browser Back Button to close open modals smoothly
  useEffect(() => {
    const isAnyModalOpen = isSettingsOpen || isWidgetGuideOpen || isShareOpen;
    if (isAnyModalOpen) {
      window.history.pushState({ modalOpen: true }, '');
    }

    const handlePopState = () => {
      // Prevent closing modal if auth popup or sync is in progress
      if (isGoogleSyncing) return;
      if (isSettingsOpen) setIsSettingsOpen(false);
      if (isWidgetGuideOpen) setIsWidgetGuideOpen(false);
      if (isShareOpen) setIsShareOpen(false);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isSettingsOpen, isWidgetGuideOpen, isShareOpen]);

  // Dedicated single widget mode containing both buttons
  if (isDedicatedWidget) {
    return (
      <>
        <OfflineIndicator />
        <DedicatedWidgetView
          onBackToApp={() => {
            setIsDedicatedWidget(false);
            const url = new URL(window.location.href);
            url.searchParams.delete('mode');
            url.searchParams.delete('widget');
            window.history.replaceState({}, '', url.toString());
          }}
          onEnableFloatingMini={() => {
            setIsDedicatedWidget(false);
            setIsMiniMode(true);
            const url = new URL(window.location.href);
            url.searchParams.delete('mode');
            url.searchParams.delete('widget');
            window.history.replaceState({}, '', url.toString());
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-black sm:bg-slate-950 text-slate-100 flex flex-col selection:bg-amber-500/30 selection:text-amber-200">
      {/* Offline Status indicator */}
      <OfflineIndicator />

      {/* Mini Widget Overlay when Mini Mode is active */}
      {isMiniMode ? (
        <div className="min-h-screen flex items-center justify-center p-6 text-center">
          <div className="space-y-4 max-w-sm">
            <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-400">
              <p>Aplikacja działa w trybie pływającego widgetu w rogu ekranu.</p>
              <button
                onClick={() => setIsMiniMode(false)}
                className="mt-3 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition"
              >
                Przywróć pełny widok
              </button>
            </div>
          </div>
          <FloatingMiniWidget onExpand={() => setIsMiniMode(false)} />
        </div>
      ) : (
        <>
          {/* Top Navbar */}
          <header className="sticky top-0 z-40 bg-slate-950/80 backdrop-blur-xl border-b border-slate-800/80">
            <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-2">
              {/* Logo & App Name */}
              <div 
                onClick={() => setActiveTab('tracker')}
                className="flex items-center gap-2.5 cursor-pointer select-none group"
              >
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-600 flex items-center justify-center text-slate-950 shadow-md shadow-amber-500/20 group-hover:scale-105 transition">
                  <Coffee className="w-5 h-5 fill-slate-950" />
                </div>
                <div>
                  <span className="font-black text-lg text-white tracking-tight">PrzerwaPro</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                {/* Cloud Drive Sync indicator / button */}
                {googleUser ? (
                  <button
                    onClick={() => setIsSettingsOpen(true)}
                    className="px-2.5 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/30 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
                    title={`Zalogowano: ${googleUser.displayName || googleUser.email} • Kopia na Dysku aktywna`}
                  >
                    <Cloud className={`w-3.5 h-3.5 text-blue-400 ${isGoogleSyncing ? 'animate-pulse' : ''}`} />
                    <span className="hidden sm:inline">Dysk</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      const ok = await signInGoogle();
                      if (!ok) {
                        setIsSettingsOpen(true);
                      }
                    }}
                    disabled={isGoogleSyncing}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                    title="Połącz z Dyskiem Google, aby chronić dane"
                  >
                    <Cloud className={`w-3.5 h-3.5 ${isGoogleSyncing ? 'text-amber-400 animate-pulse' : 'text-slate-400'}`} />
                    <span className="hidden sm:inline">{isGoogleSyncing ? 'Łączę...' : 'Chroń dane'}</span>
                  </button>
                )}

                {/* 1. Share & QR */}
                <button
                  onClick={() => setIsShareOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-amber-200 border border-amber-500/30 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
                  title="Udostępnij webhook i kod QR koledze z pracy"
                >
                  <QrCode className="w-3.5 h-3.5 text-amber-400" />
                  <span>Udostępnij / QR</span>
                </button>

                {/* 2. Settings */}
                <button
                  onClick={() => setIsSettingsOpen(true)}
                  className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-amber-400 border border-slate-800 transition cursor-pointer"
                  title="Ustawienia i konfiguracja"
                >
                  <SettingsIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          </header>

          {/* Navigation Sub-bar */}
          <nav className="max-w-4xl mx-auto px-4 pt-4 pb-2 w-full">
            <div className="flex items-center p-1 bg-slate-900/90 border border-slate-800 rounded-2xl max-w-sm mx-auto shadow-inner">
              <button
                onClick={() => setActiveTab('tracker')}
                className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeTab === 'tracker'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Licznik przerw</span>
                {activeBreak && (
                  <span className="w-2 h-2 rounded-full bg-slate-950 animate-ping" />
                )}
              </button>

              <button
                onClick={() => setActiveTab('calendar')}
                className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeTab === 'calendar'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                <span>Kalendarz</span>
              </button>
            </div>
          </nav>

          {/* One-tap Push activation banner for coworkers (shown only until device is subscribed) */}
          {!showOnboarding &&
            !pushBannerDismissed &&
            oneSignalStatus.backendConfigured &&
            !oneSignalStatus.optedIn &&
            oneSignalStatus.permission !== 'unsupported' && (
              <div className="max-w-4xl mx-auto px-4 pt-3 w-full">
                <div className="p-3 rounded-2xl bg-gradient-to-r from-violet-950/70 via-slate-900 to-slate-900 border border-violet-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-lg">
                  <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-violet-500/20 text-violet-300 flex items-center justify-center shrink-0">
                      <Bell className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white leading-tight">
                        Włącz prawdziwe powiadomienia Push (alarm w tle)
                      </p>
                      <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                        {pushBannerMsg || 'Godzina powrotu i alarmy z dźwiękiem nawet przy zminimalizowanej aplikacji.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      disabled={isOneSignalBusy}
                      onClick={async () => {
                        setPushBannerMsg(null);
                        const res = await enableOneSignalPush();
                        if (!res.success) {
                          setPushBannerMsg(res.message);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50 active:scale-95 shadow-sm"
                    >
                      {isOneSignalBusy ? 'Włączam...' : 'Włącz Push'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPushBannerDismissed(true)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                      title="Ukryj"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

          {/* Main Content Area */}
          <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 pb-20">
            {activeTab === 'tracker' && (
              <MainBreakTracker
                onOpenCalendar={() => setActiveTab('calendar')}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onOpenWidgetGuide={() => setIsWidgetGuideOpen(true)}
              />
            )}

            {activeTab === 'calendar' && <BreakCalendar />}
          </main>

          {/* Modals */}
          <SettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
          />

          <WidgetGuideModal
            isOpen={isWidgetGuideOpen}
            onClose={() => setIsWidgetGuideOpen(false)}
            onToggleMiniMode={() => setIsMiniMode(true)}
            onOpenDedicatedWidget={() => setIsDedicatedWidget(true)}
          />

          <ShareModal
            isOpen={isShareOpen}
            onClose={() => setIsShareOpen(false)}
          />

          <WelcomeOnboardingModal
            isOpen={showOnboarding}
            onComplete={handleCompleteOnboarding}
          />

          {/* Floating Undo Toast for accidental Start / Stop */}
          {undoState && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl bg-slate-900/95 border border-amber-500/50 shadow-2xl backdrop-blur-md text-white text-xs animate-in slide-in-from-bottom-4 shadow-amber-500/20">
              <div className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping shrink-0" />
              <span className="font-semibold text-slate-200">{undoState.label}</span>
              {undoState.type === 'stop' && undoState.payload?.completedBreak && (
                <button
                  type="button"
                  onClick={() => addBreakToCalendar(undoState.payload.completedBreak)}
                  className="px-2.5 py-1.5 rounded-xl bg-blue-500/25 hover:bg-blue-500/40 text-blue-200 border border-blue-500/40 font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                  title="Dodaj to wydarzenie do Kalendarza w telefonie"
                >
                  <CalendarPlus className="w-3.5 h-3.5 text-blue-300" />
                  <span>Kalendarz</span>
                </button>
              )}
              <button
                onClick={undoLastAction}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition flex items-center gap-1.5 cursor-pointer shadow-md active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Cofnij</span>
              </button>
              <button
                onClick={dismissUndo}
                className="text-slate-400 hover:text-white p-1 ml-1 cursor-pointer"
                title="Zamknij"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </>
      )}

    </div>
  );
}

export default function App() {
  return (
    <BreakProvider>
      <AppContent />
    </BreakProvider>
  );
}
