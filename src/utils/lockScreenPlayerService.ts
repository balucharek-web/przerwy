/**
 * Built-in Lock-Screen Live Second-by-Second Timer (Media Session API) for PrzerwaPro
 *
 * Works 100% free inside Chrome on work Android phones (zero APK, zero Play Store apps, zero ads).
 *
 * How it works:
 * - Generates an inaudible 8 kHz 8-bit PCM WAV Blob whose exact duration matches the remaining break time.
 * - Plays it inside an HTMLAudioElement at whisper-low non-zero amplitude (~ -78 dB, completely inaudible)
 *   so Android Chrome treats it as active media and displays Android's native MediaStyle player widget
 *   on BOTH the unlocked notification shade AND the lock screen.
 * - Android System UI itself ticks the timer second-by-second (00:01, 00:02, 00:03... / 30:00)
 *   with a live progress bar even while the screen is locked!
 * - Runs alongside OneSignal Cloud Push (so even if the user plays YouTube/Spotify and Android pauses
 *   the silent track, cloud push alarms at 3 min / 0 min / +5 min still fire reliably).
 */

const SAMPLE_RATE = 8000;
const MIN_DURATION_SEC = 20;
const MAX_DURATION_SEC = 3600; // 60 min max (~28.8 MB buffer, instantly freed on Stop)

let audioEl: HTMLAudioElement | null = null;
let activeBlobUrl: string | null = null;
let activeDurationSec = 1800;
let activeStartTimestampMs = 0;
let activeParams: LockScreenPlayerParams | null = null;
let metadataTickerId: ReturnType<typeof setInterval> | null = null;
let lastRenderedSecond = -1;

function formatMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function stopMetadataTicker() {
  if (metadataTickerId !== null) {
    clearInterval(metadataTickerId);
    metadataTickerId = null;
  }
  lastRenderedSecond = -1;
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Generates a finite 8 kHz 16-bit signed mono PCM WAV Blob containing a pure 20 Hz sine wave
 * at ~ -26 dBFS digital RMS (with audio.volume = 0.85).
 *
 * Why 20 Hz pure sine at -26 dBFS?
 * - Chromium's AudioPowerMonitor rejects audio quieter than -50 dBFS as "silent" and refuses
 *   to create an Android MediaSession / lock-screen Media Player notification.
 * - At -26 dBFS, Chromium reliably marks the element as AUDIBLE and displays the native
 *   Android MediaStyle player widget on both the notification shade and lock screen.
 * - Smartphone micro-speakers cannot acoustically reproduce 20 Hz (cutoff ~250–350 Hz) and
 *   16-bit pure sine has zero harmonics / zero hiss, making it completely silent to human ears.
 */
function buildSilentWavBlob(durationSeconds: number): Blob {
  const clampedDuration = Math.max(MIN_DURATION_SEC, Math.min(MAX_DURATION_SEC, Math.ceil(durationSeconds)));
  const numSamples = clampedDuration * SAMPLE_RATE;
  const bytesPerSample = 2; // 16-bit signed PCM
  const dataSize = numSamples * bytesPerSample;
  const headerSize = 44;
  const buffer = new ArrayBuffer(headerSize + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * bytesPerSample, true); // ByteRate
  view.setUint16(32, bytesPerSample, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample (16-bit signed LE)
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Precompute one exact 20 Hz cycle (8000 / 20 = 400 samples) for super-fast generation
  const freq = 20;
  const cycleLength = Math.round(SAMPLE_RATE / freq); // 400 samples
  const peakAmplitude = Math.round(0.08 * 32767); // ~2621 (~ -22 dBFS peak, -26.4 dBFS RMS at vol 0.85)
  const oneCycle = new Int16Array(cycleLength);
  for (let i = 0; i < cycleLength; i++) {
    oneCycle[i] = Math.round(Math.sin((2 * Math.PI * i) / cycleLength) * peakAmplitude);
  }

  const samples = new Int16Array(buffer, headerSize, numSamples);
  for (let offset = 0; offset < numSamples; offset += cycleLength) {
    const remaining = numSamples - offset;
    if (remaining >= cycleLength) {
      samples.set(oneCycle, offset);
    } else {
      samples.set(oneCycle.subarray(0, remaining), offset);
    }
  }

  // Smooth 150 ms fade-in & fade-out to prevent any start/stop click
  const fadeSamples = Math.min(Math.floor(SAMPLE_RATE * 0.15), Math.floor(numSamples / 4));
  for (let i = 0; i < fadeSamples; i++) {
    const gain = i / fadeSamples;
    samples[i] = Math.round(samples[i] * gain);
    const tailIdx = numSamples - 1 - i;
    samples[tailIdx] = Math.round(samples[tailIdx] * gain);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function getOrCreateAudioElement(): HTMLAudioElement | null {
  if (typeof document === 'undefined') return null;
  if (!audioEl) {
    audioEl = document.createElement('audio');
    audioEl.preload = 'auto';
    audioEl.loop = false;
    audioEl.muted = false;
    audioEl.volume = 0.85; // Combined with 20 Hz -22 dBFS 16-bit sine => -26.4 dBFS digital RMS (passes Chrome -50 dBFS threshold!)
    audioEl.setAttribute('playsinline', 'true');
    audioEl.style.display = 'none';
    audioEl.setAttribute('aria-hidden', 'true');
    if (document.body) {
      document.body.appendChild(audioEl);
    }
  } else if (document.body && !document.body.contains(audioEl)) {
    document.body.appendChild(audioEl);
  }
  return audioEl;
}

function getAppBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const pathname = window.location.pathname || '/';
  const dirPath = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname.replace(/\/[^/]*$/, '');
  return `${window.location.origin}${dirPath}`;
}

function updateMediaSessionMetadata(params: {
  returnTimeLabel: string;
  durationSeconds: number;
  elapsedSeconds?: number;
  isOverLimit?: boolean;
  isTest?: boolean;
}) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') {
    return;
  }

  const appBase = getAppBaseUrl();
  const elapsed = Math.max(0, Math.floor(params.elapsedSeconds || 0));
  const remaining = Math.max(0, Math.ceil(params.durationSeconds - elapsed));
  const overtimeSec = Math.max(0, elapsed - Math.floor(params.durationSeconds));
  const isOver = Boolean(params.isOverLimit) || (!params.isTest && elapsed >= params.durationSeconds);

  const title = params.isTest
    ? `🧪 Test: zostało ${formatMMSS(remaining)} • Powrót ${params.returnTimeLabel}`
    : isOver
    ? `🚨 Po czasie +${formatMMSS(overtimeSec)} • Wracaj!`
    : `⏳ Zostało ${formatMMSS(remaining)} • Powrót ${params.returnTimeLabel}`;

  const artist = params.isTest
    ? `PrzerwaPro • Test bez Google Chat (${formatMMSS(elapsed)} / ${formatMMSS(params.durationSeconds)})`
    : isOver
    ? 'PrzerwaPro • Przekroczony limit przerwy!'
    : `PrzerwaPro • Trwa ${formatMMSS(elapsed)} / ${formatMMSS(params.durationSeconds)}`;

  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      album: 'Sekundowy licznik na żywo',
      artwork: [
        { src: `${appBase}/pwa-192x192.png`, sizes: '192x192', type: 'image/png' },
        { src: `${appBase}/pwa-512x512.png`, sizes: '512x512', type: 'image/png' },
      ],
    });
  } catch {
    // Ignore metadata errors on unsupported browsers
  }
}

function syncPositionState(positionSeconds: number, durationSeconds: number, isPlaying: boolean) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    if (typeof navigator.mediaSession.setPositionState === 'function') {
      const safeDuration = Math.max(1, durationSeconds);
      const safePosition = Math.max(0, Math.min(safeDuration, positionSeconds));
      navigator.mediaSession.setPositionState({
        duration: safeDuration,
        playbackRate: 1.0,
        position: safePosition,
      });
    }
  } catch {
    // Ignore positionState errors
  }
}

export interface LockScreenPlayerParams {
  durationSeconds: number; // Total time available for this break (e.g. 1800s = 30 min)
  elapsedSeconds?: number; // Current elapsed time of this break (0 when starting fresh)
  startTimestampMs: number;
  returnTimeLabel: string;
  isOverLimit?: boolean;
  isTest?: boolean;
  onEnded?: () => void;
}

/**
 * Starts the native Android Media Player widget on the notification bar and lock screen.
 * MUST be invoked inside a user gesture (e.g. clicking START) for Chrome autoplay compliance.
 */
export function startLockScreenMediaPlayer(params: LockScreenPlayerParams): boolean {
  if (typeof window === 'undefined') return false;

  const el = getOrCreateAudioElement();
  if (!el) return false;

  try {
    // Clean up any previous blob
    if (activeBlobUrl) {
      URL.revokeObjectURL(activeBlobUrl);
      activeBlobUrl = null;
    }

    const durationSec = Math.max(
      MIN_DURATION_SEC,
      Math.min(MAX_DURATION_SEC, Math.ceil(params.durationSeconds > 0 ? params.durationSeconds : 1800))
    );
    const initialElapsed = Math.max(0, Math.min(durationSec - 1, Math.floor(params.elapsedSeconds || 0)));

    stopMetadataTicker();
    activeDurationSec = durationSec;
    activeStartTimestampMs = params.startTimestampMs;
    activeParams = { ...params, durationSeconds: durationSec };

    const wavBlob = buildSilentWavBlob(durationSec);
    activeBlobUrl = URL.createObjectURL(wavBlob);

    el.src = activeBlobUrl;
    el.volume = 0.85;
    el.muted = false;
    el.loop = false;

    const getRealElapsed = () => Math.max(0, (Date.now() - activeStartTimestampMs) / 1000);

    const applySeekAndMetadata = (forceMetadata = false) => {
      try {
        const realElapsed = getRealElapsed();
        const clampedPos = Math.min(activeDurationSec - 0.5, realElapsed);
        if (!el.paused && Math.abs(el.currentTime - clampedPos) > 1.5) {
          el.currentTime = clampedPos;
        }
        const wholeSec = Math.floor(realElapsed);
        if (forceMetadata || wholeSec !== lastRenderedSecond) {
          lastRenderedSecond = wholeSec;
          updateMediaSessionMetadata({
            returnTimeLabel: params.returnTimeLabel,
            durationSeconds: durationSec,
            elapsedSeconds: realElapsed,
            isOverLimit: params.isOverLimit,
            isTest: params.isTest,
          });
        }
        syncPositionState(Math.min(activeDurationSec, realElapsed), activeDurationSec, !el.paused);
      } catch {
        // Ignore seek errors before metadata ready
      }
    };

    const startMetadataTicker = () => {
      stopMetadataTicker();
      metadataTickerId = setInterval(() => {
        if (!audioEl || !activeStartTimestampMs || !activeParams) {
          stopMetadataTicker();
          return;
        }
        applySeekAndMetadata(false);
      }, 1000);
    };

    const refreshSession = () => {
      applySeekAndMetadata(true);
      if (!el.paused) {
        startMetadataTicker();
      }
    };

    el.onloadedmetadata = () => {
      if (initialElapsed > 0) {
        try {
          el.currentTime = initialElapsed;
        } catch {}
      }
      refreshSession();
    };

    el.onplay = refreshSession;
    el.onplaying = refreshSession;

    el.onpause = () => {
      stopMetadataTicker();
      syncPositionState(el.currentTime || 0, activeDurationSec, false);
    };

    // When the break time reaches 00:00 (end of track), keep showing overtime (or auto-clean in test mode)
    el.onended = () => {
      stopMetadataTicker();
      if (params.isTest) {
        stopLockScreenMediaPlayer();
        if (typeof params.onEnded === 'function') {
          params.onEnded();
        }
        return;
      }
      updateMediaSessionMetadata({
        returnTimeLabel: params.returnTimeLabel,
        durationSeconds: durationSec,
        elapsedSeconds: durationSec,
        isOverLimit: true,
      });
      syncPositionState(activeDurationSec, activeDurationSec, false);
    };

    // Register MediaSession handlers so the lock-screen player stays accurate & pocket-safe
    if ('mediaSession' in navigator) {
      updateMediaSessionMetadata({
        returnTimeLabel: params.returnTimeLabel,
        durationSeconds: durationSec,
        elapsedSeconds: initialElapsed,
        isOverLimit: params.isOverLimit,
        isTest: params.isTest,
      });

      const safeSetHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
        try {
          navigator.mediaSession.setActionHandler(action, handler);
        } catch {
          // Action not supported by this browser
        }
      };

      safeSetHandler('play', () => {
        const realElapsed = Math.max(
          0,
          Math.min(activeDurationSec - 0.5, (Date.now() - activeStartTimestampMs) / 1000)
        );
        try {
          el.currentTime = realElapsed;
        } catch {}
        el.play().catch(() => {});
      });

      safeSetHandler('pause', () => {
        el.pause();
      });

      // Disable seeking so accidental pocket touches cannot drag the timer bar
      safeSetHandler('seekbackward', null);
      safeSetHandler('seekforward', null);
      safeSetHandler('seekto', null);
      safeSetHandler('previoustrack', null);
      safeSetHandler('nexttrack', null);
    }

    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err) => {
        console.warn('[LockScreenPlayer] Autoplay blocked until interaction:', err);
      });
    }

    return true;
  } catch (err) {
    console.warn('[LockScreenPlayer] Failed to start:', err);
    return false;
  }
}

/**
 * Re-syncs the audio playback position with wall-clock time (e.g. when returning to the app).
 */
export function syncLockScreenMediaPlayer(): void {
  if (!audioEl || !activeBlobUrl || !activeStartTimestampMs) return;
  try {
    const realElapsed = Math.max(0, (Date.now() - activeStartTimestampMs) / 1000);
    if (activeParams) {
      updateMediaSessionMetadata({
        returnTimeLabel: activeParams.returnTimeLabel,
        durationSeconds: activeDurationSec,
        elapsedSeconds: realElapsed,
        isOverLimit: activeParams.isOverLimit,
        isTest: activeParams.isTest,
      });
    }
    if (realElapsed >= activeDurationSec) {
      syncPositionState(activeDurationSec, activeDurationSec, false);
      return;
    }
    if (!audioEl.paused && Math.abs(audioEl.currentTime - realElapsed) > 2) {
      audioEl.currentTime = realElapsed;
    }
    syncPositionState(realElapsed, activeDurationSec, !audioEl.paused);
  } catch {
    // Ignore sync errors
  }
}

/**
 * Immediately stops the silent audio track, frees memory, and dismisses the Android lock-screen player.
 */
export function stopLockScreenMediaPlayer(): void {
  stopMetadataTicker();
  activeStartTimestampMs = 0;
  activeParams = null;
  try {
    if (audioEl) {
      audioEl.onloadedmetadata = null;
      audioEl.onplay = null;
      audioEl.onplaying = null;
      audioEl.onpause = null;
      audioEl.onended = null;
      audioEl.pause();
      audioEl.removeAttribute('src');
      audioEl.load();
    }
  } catch {
    // Ignore cleanup errors
  }

  if (activeBlobUrl) {
    try {
      URL.revokeObjectURL(activeBlobUrl);
    } catch {}
    activeBlobUrl = null;
  }

  if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
    try {
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.metadata = null;
    } catch {
      // Ignore
    }
  }
}

export function isLockScreenMediaPlayerActive(): boolean {
  return Boolean(audioEl && activeBlobUrl && !audioEl.paused);
}

/**
 * Starts a safe local test of the lock-screen Media Player (default 30 seconds)
 * without starting a real break or sending anything to Google Chat / Sheets / Push.
 */
export function startLockScreenPlayerTest(durationSeconds = 30, onEnded?: () => void): boolean {
  const safeDuration = Math.max(20, Math.min(120, Math.round(durationSeconds)));
  const nowMs = Date.now();
  const endDate = new Date(nowMs + safeDuration * 1000);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const returnTimeLabel = `${pad2(endDate.getHours())}:${pad2(endDate.getMinutes())}`;

  return startLockScreenMediaPlayer({
    durationSeconds: safeDuration,
    elapsedSeconds: 0,
    startTimestampMs: nowMs,
    returnTimeLabel,
    isTest: true,
    onEnded,
  });
}
