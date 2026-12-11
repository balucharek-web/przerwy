// Web Audio API Synthesizer and Background Audio Keep-Alive for Mobile/Android/iOS Lock Screen
import type { AlarmSoundPreset } from '../types';

let audioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function normalizeVolume(volume?: number): number {
  if (volume === undefined || volume === null) return 0.8;
  const num = Number(volume);
  if (isNaN(num)) return 0.8;
  return Math.max(0, Math.min(100, num)) / 100;
}

let keepAliveOsc: OscillatorNode | null = null;
let keepAliveGain: GainNode | null = null;

/**
 * Starts silent Web Audio keep-alive to maintain background execution on Android / mobile browsers.
 * CRITICAL: We use Web Audio API (AudioContext) instead of an HTML <audio> element.
 * Playing an HTML <audio> element causes Android Chrome to spawn a duplicate Media Player notification!
 * Web Audio API keeps the background audio thread active WITHOUT creating any media player widget!
 */
export function startBackgroundKeepAlive() {
  if (typeof window === 'undefined') return;
  try {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!keepAliveOsc) {
      keepAliveOsc = ctx.createOscillator();
      keepAliveGain = ctx.createGain();

      // Sub-audible 12Hz sine wave with tiny gain (0.0001)
      keepAliveOsc.type = 'sine';
      keepAliveOsc.frequency.setValueAtTime(12, ctx.currentTime);
      keepAliveGain.gain.setValueAtTime(0.0001, ctx.currentTime);

      keepAliveOsc.connect(keepAliveGain);
      keepAliveGain.connect(ctx.destination);
      keepAliveOsc.start();
    }
  } catch (e) {
    // Ignore keep-alive errors
  }
}

/**
 * Stops silent background audio keep-alive when break ends
 */
export function stopBackgroundKeepAlive() {
  if (typeof window === 'undefined') return;
  try {
    if (keepAliveOsc) {
      keepAliveOsc.stop();
      keepAliveOsc.disconnect();
      keepAliveOsc = null;
    }
    if (keepAliveGain) {
      keepAliveGain.disconnect();
      keepAliveGain = null;
    }
  } catch (e) {
    // Ignore
  }
}

export interface AlarmSoundOption {
  id: AlarmSoundPreset;
  name: string;
  description: string;
}

export const ALARM_SOUND_PRESETS: AlarmSoundOption[] = [
  { id: 'classic', name: 'Klasyczny dzwonek', description: 'Ciepły podwójny sygnał' },
  { id: 'bell', name: 'Krystaliczny dzwonek', description: 'Wyraźny dzwonek recepcyjny' },
  { id: 'digital', name: 'Cyfrowy zegarek', description: 'Szybkie, ostre pikanie' },
  { id: 'radar', name: 'Radar', description: 'Mocny impuls jak w telefonie' },
  { id: 'melody', name: 'Przyjazna melodia', description: 'Delikatny akord muzyczny' },
  { id: 'siren', name: 'Alarm halowy', description: 'Bardzo głośny na halę' },
];

function playEnvelopeTone(
  ctx: AudioContext,
  freq: number,
  start: number,
  duration: number,
  vol: number,
  type: OscillatorType = 'sine',
  gainScale = 0.45,
  endFreq?: number
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration * 0.85);
  }

  const targetGain = Math.max(0.001, gainScale * vol);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(targetGain, start + Math.min(0.03, duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + duration + 0.02);
}

/**
 * Plays a distinct 3-minute warning alarm using the selected sound preset and volume
 */
export function playWarningAlarm(volume: number = 80, preset: AlarmSoundPreset = 'classic') {
  const vol = normalizeVolume(volume);
  if (vol <= 0) return;

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('app-sound', { detail: { type: 'warning', volume, preset, timestamp: Date.now() } }));
    }
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    const now = ctx.currentTime;

    switch (preset) {
      case 'bell': {
        // Bright harmonic reception bell (3 clear strikes)
        [0, 0.48, 0.96].forEach((offset) => {
          playEnvelopeTone(ctx, 1318.5, now + offset, 0.42, vol, 'sine', 0.42);
          playEnvelopeTone(ctx, 2637, now + offset, 0.25, vol, 'sine', 0.22);
          playEnvelopeTone(ctx, 3951, now + offset, 0.14, vol, 'triangle', 0.1);
        });
        break;
      }
      case 'digital': {
        // Crisp wristwatch double-beeps
        [0, 0.14, 0.52, 0.66, 1.04, 1.18].forEach((offset) => {
          playEnvelopeTone(ctx, 2400, now + offset, 0.09, vol, 'square', 0.26);
        });
        break;
      }
      case 'radar': {
        // Resonant radar sonar pulses
        [0, 0.45, 0.9].forEach((offset) => {
          playEnvelopeTone(ctx, 880, now + offset, 0.34, vol, 'triangle', 0.45, 1320);
          playEnvelopeTone(ctx, 1760, now + offset + 0.04, 0.24, vol, 'sine', 0.25, 1320);
        });
        break;
      }
      case 'melody': {
        // Pleasant major arpeggio chime (C5-E5-G5-C6)
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          playEnvelopeTone(ctx, freq, now + idx * 0.18, 0.38, vol, 'sine', 0.42);
        });
        playEnvelopeTone(ctx, 1046.5, now + 0.85, 0.55, vol, 'triangle', 0.38);
        break;
      }
      case 'siren': {
        // High-visibility dual-tone industrial alert
        [0, 0.42, 0.84].forEach((offset) => {
          playEnvelopeTone(ctx, 980, now + offset, 0.18, vol, 'sawtooth', 0.35);
          playEnvelopeTone(ctx, 1320, now + offset + 0.19, 0.18, vol, 'sawtooth', 0.35);
        });
        break;
      }
      case 'classic':
      default: {
        playEnvelopeTone(ctx, 784, now + 0.0, 0.35, vol, 'triangle', 0.45); // G5
        playEnvelopeTone(ctx, 1046, now + 0.25, 0.45, vol, 'sine', 0.45);   // C6
        playEnvelopeTone(ctx, 784, now + 0.7, 0.35, vol, 'triangle', 0.45);
        playEnvelopeTone(ctx, 1046, now + 0.95, 0.45, vol, 'sine', 0.45);
        playEnvelopeTone(ctx, 880, now + 1.4, 0.4, vol, 'triangle', 0.45);  // A5
        playEnvelopeTone(ctx, 1174, now + 1.7, 0.6, vol, 'sine', 0.45);     // D6
        break;
      }
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([250, 100, 250, 100, 450]);
      } catch {
        // Ignore
      }
    }
  } catch (err) {
    console.warn('Audio playback failed:', err);
  }
}

/**
 * Plays an urgent limit-reached alarm (when break limit is 0 / fully used) with selected preset & volume
 */
export function playLimitReachedAlarm(volume: number = 80, preset: AlarmSoundPreset = 'classic') {
  const vol = normalizeVolume(volume);
  if (vol <= 0) return;

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('app-sound', { detail: { type: 'limit', volume, preset, timestamp: Date.now() } }));
    }
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    const now = ctx.currentTime;

    switch (preset) {
      case 'bell': {
        // Rapid 5-strike urgent bell
        for (let i = 0; i < 5; i++) {
          const offset = i * 0.26;
          playEnvelopeTone(ctx, 1568, now + offset, 0.24, vol, 'sine', 0.48);
          playEnvelopeTone(ctx, 3136, now + offset, 0.16, vol, 'triangle', 0.26);
        }
        break;
      }
      case 'digital': {
        // Urgent 4-beep stopwatch burst x2
        [0, 0.11, 0.22, 0.33, 0.65, 0.76, 0.87, 0.98].forEach((offset) => {
          playEnvelopeTone(ctx, 2800, now + offset, 0.08, vol, 'square', 0.32);
        });
        break;
      }
      case 'radar': {
        // Fast insistent radar pulse
        for (let i = 0; i < 5; i++) {
          const offset = i * 0.28;
          playEnvelopeTone(ctx, 1100, now + offset, 0.22, vol, 'sawtooth', 0.34, 1650);
          playEnvelopeTone(ctx, 880, now + offset + 0.03, 0.2, vol, 'triangle', 0.38, 1320);
        }
        break;
      }
      case 'melody': {
        // Urgent ascending-descending chime fanfare
        const notes = [659.25, 783.99, 1046.5, 1318.5, 1046.5, 1318.5];
        notes.forEach((freq, idx) => {
          playEnvelopeTone(ctx, freq, now + idx * 0.15, 0.28, vol, 'triangle', 0.48);
        });
        break;
      }
      case 'siren': {
        // Full alternating warehouse siren
        for (let i = 0; i < 4; i++) {
          const offset = i * 0.36;
          playEnvelopeTone(ctx, 850, now + offset, 0.17, vol, 'sawtooth', 0.45, 1450);
          playEnvelopeTone(ctx, 1450, now + offset + 0.18, 0.17, vol, 'sawtooth', 0.45, 850);
        }
        break;
      }
      case 'classic':
      default: {
        for (let i = 0; i < 5; i++) {
          const startTime = now + i * 0.28;
          playEnvelopeTone(ctx, 950, startTime, 0.22, vol, 'sawtooth', 0.4, 450);
        }
        break;
      }
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([400, 150, 400, 150, 800]);
      } catch {
        // Ignore
      }
    }
  } catch (err) {
    console.warn('Audio playback failed:', err);
  }
}

/**
 * Subtle feedback sound on start or stop with volume control
 */
export function playToggleFeedback(isStart: boolean, volume: number = 80) {
  const vol = normalizeVolume(volume);
  if (vol <= 0) return;

  try {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    if (isStart) {
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.12); // G5
    } else {
      osc.frequency.setValueAtTime(659.25, now); // E5
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.15); // A4
    }

    const targetGain = Math.max(0.001, 0.2 * vol);
    gain.gain.setValueAtTime(targetGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.2);
  } catch (err) {
    // Ignore click sound errors
  }
}

/**
 * Dispatches a system notification with vibration and sound.
 * CRITICAL for Android: On Android Chrome, `new Notification(...)` throws
 * "TypeError: Illegal constructor. Use ServiceWorkerRegistration.showNotification() instead."
 * This helper uses `serviceWorker.ready.showNotification` so vibrations and lock-screen
 * notifications reliably show on Android and desktop.
 */
export interface ExtendedNotificationOptions extends NotificationOptions {
  vibrate?: number | number[];
  renotify?: boolean;
}

export async function sendSystemNotification(title: string, options?: ExtendedNotificationOptions): Promise<boolean> {
  if (typeof window === 'undefined') {
    return false;
  }

  const origin = window.location.origin;
  const cleanPath = window.location.pathname.replace(/\/+$/, '');
  const appBase = `${origin}${cleanPath}`;
  const notificationOptions: any = {
    icon: `${appBase}/pwa-192x192.png`,
    badge: `${appBase}/icon.svg`,
    vibrate: [500, 150, 500, 150, 800],
    visibility: 'public',
    silent: false,
    renotify: true,
    ...options,
  };

  // Always dispatch in-app notification event for preview simulation
  try {
    window.dispatchEvent(
      new CustomEvent('app-notification', {
        detail: {
          title,
          options: notificationOptions,
          timestamp: Date.now(),
        },
      })
    );
  } catch {}

  if (!('Notification' in window)) {
    return false;
  }

  // Check permission, request if default
  let permission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  if (permission !== 'granted') {
    return false;
  }

  // 1. Try Service Worker showNotification (works on Android Chrome!)
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.showNotification) {
        await reg.showNotification(title, notificationOptions as any);
        return true;
      }
    } catch (swErr) {
      console.warn('ServiceWorker showNotification failed, trying fallback:', swErr);
    }
  }

  // 2. Fallback to standard window.Notification (works on desktop Safari/Firefox/Chrome)
  try {
    new Notification(title, notificationOptions);
    return true;
  } catch (notifErr) {
    console.warn('Notification constructor failed:', notifErr);
    return false;
  }
}
