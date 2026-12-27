let audioEl: HTMLAudioElement | null = null;

export function playChime(enabled: boolean): void {
  if (!enabled) return;
  try {
    if (!audioEl) {
      audioEl = new Audio('./clang_and_wobble.oga');
      audioEl.preload = 'auto';
    }
    audioEl.currentTime = 0;
    void audioEl.play().catch(() => {
      // Ignore autoplay restrictions
    });
  } catch {
    // Ignore audio errors
  }
}
