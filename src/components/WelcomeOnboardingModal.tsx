import React, { useState } from 'react';
import { Coffee, User, Bell, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';
import { useBreaks } from '../context/BreakContext';

interface WelcomeOnboardingModalProps {
  isOpen: boolean;
  onComplete: () => void;
}

export const WelcomeOnboardingModal: React.FC<WelcomeOnboardingModalProps> = ({
  isOpen,
  onComplete,
}) => {
  const {
    settings,
    updateSettings,
    oneSignalStatus,
    isOneSignalBusy,
    enableOneSignalPush,
  } = useBreaks();

  const initialName =
    settings.googleChatUserName && settings.googleChatUserName.trim().toLowerCase() !== 'pracownik'
      ? settings.googleChatUserName.trim()
      : '';

  const [nameInput, setNameInput] = useState(initialName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [pushFeedback, setPushFeedback] = useState<{ success: boolean; message: string } | null>(null);

  if (!isOpen) return null;

  const trimmedName = nameInput.trim();
  const isValidName =
    trimmedName.length >= 2 && trimmedName.toLowerCase() !== 'pracownik';

  const handleEnablePush = async () => {
    setPushFeedback(null);
    const res = await enableOneSignalPush();
    if (res.success) {
      updateSettings({ oneSignalEnabled: true });
    }
    setPushFeedback(res);
  };

  const handleFinish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidName) {
      setNameError('Wpisz swoje imię (min. 2 litery), żeby Twoje przerwy były podpisane.');
      return;
    }
    updateSettings({
      googleChatUserName: trimmedName,
      oneSignalEnabled: true,
    });
    onComplete();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-6 shadow-2xl text-slate-200 space-y-5 animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-600 flex items-center justify-center text-slate-950 shadow-lg shadow-amber-500/25">
            <Coffee className="w-6 h-6 fill-slate-950" />
          </div>
          <h2 className="text-lg font-black text-white tracking-tight">
            Witaj w PrzerwaPro!
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Szybka konfiguracja w 10 sekund — wpisz swoje imię i włącz alarmy na telefonie.
          </p>
        </div>

        <form onSubmit={handleFinish} className="space-y-4">
          {/* Step 1: Name */}
          <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/80 space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-black flex items-center justify-center shrink-0">
                1
              </span>
              <label htmlFor="onboarding-name" className="text-xs font-bold text-white">
                Jak masz na imię?
              </label>
            </div>
            <div className="relative">
              <User className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
              <input
                id="onboarding-name"
                type="text"
                autoFocus
                autoComplete="given-name"
                placeholder="np. Tomek, Ania, Marek..."
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (nameError) setNameError(null);
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-white text-sm font-semibold focus:outline-none focus:border-amber-500 placeholder:text-slate-600"
              />
            </div>
            {nameError ? (
              <p className="text-[11px] text-rose-400 font-medium">{nameError}</p>
            ) : (
              <p className="text-[10px] text-slate-400">
                Dzięki temu Twoje przerwy zapiszą się pod Twoim imieniem zamiast „Pracownik”.
              </p>
            )}
          </div>

          {/* Step 2: Push Notifications */}
          {oneSignalStatus.permission !== 'unsupported' && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-violet-950/40 via-slate-900 to-slate-900 border border-violet-500/35 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-violet-500 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span className="text-xs font-bold text-white">
                    Powiadomienia Push na telefonie
                  </span>
                </div>
                {oneSignalStatus.optedIn && (
                  <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Gotowe
                  </span>
                )}
              </div>

              <p className="text-[11px] text-slate-300 leading-relaxed">
                START pojawia się po cichu na pasku, a głośny alarm obudzi Cię 3 min przed końcem i na końcu przerwy — nawet na zablokowanym ekranie.
              </p>

              {!oneSignalStatus.optedIn ? (
                <button
                  type="button"
                  onClick={handleEnablePush}
                  disabled={isOneSignalBusy}
                  className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-violet-600/20 transition cursor-pointer disabled:opacity-50 active:scale-[0.98]"
                >
                  <Bell className="w-4 h-4" />
                  <span>{isOneSignalBusy ? 'Włączam powiadomienia...' : 'Włącz powiadomienia Push'}</span>
                </button>
              ) : (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Ten telefon jest już gotowy do odbioru powiadomień Push!</span>
                </div>
              )}

              {pushFeedback && !oneSignalStatus.optedIn && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                    pushFeedback.success
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                      : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                  }`}
                >
                  {pushFeedback.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <span className="leading-relaxed">{pushFeedback.message}</span>
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="space-y-2 pt-1">
            <button
              type="submit"
              className="w-full py-3 px-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25 transition cursor-pointer active:scale-[0.98]"
            >
              <span>Zapisz i zacznij korzystać</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onComplete}
              className="w-full py-1.5 text-[11px] text-slate-500 hover:text-slate-300 transition cursor-pointer"
            >
              Pomiń na razie (ustawię później w Ustawieniach)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
