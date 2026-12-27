let audioEl: HTMLAudioElement | null = null;
let audioCtx: AudioContext | null = null;

function playWebAudioChime(): void {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(660, now);
  osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.36);
}

export function playChime(enabled: boolean): void {
  if (!enabled) return;
  try {
    if (!audioEl) {
      audioEl = new Audio('./clang_and_wobble.oga');
      audioEl.preload = 'auto';
    }
    const canPlayOgg = audioEl.canPlayType('audio/ogg; codecs=opus') !== '';
    if (!canPlayOgg) {
      playWebAudioChime();
      return;
    }
    audioEl.currentTime = 0;
    void audioEl.play().catch(() => {
      playWebAudioChime();
    });
  } catch {
    try {
      playWebAudioChime();
    } catch {
      // Ignore audio errors
    }
  }
}

export function triggerHaptic(pattern: number | number[] = 18): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore vibration errors
  }
}
