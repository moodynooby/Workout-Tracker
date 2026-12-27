import { useEffect, useState } from 'preact/hooks';

interface RestTimerProps {
  defaultSeconds: number;
  triggerKey: number;
  autoStart: boolean;
  onFinished: () => void;
}

const PRESETS = [60, 90, 120, 180];

function formatTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function RestTimer({ defaultSeconds, triggerKey, autoStart, onFinished }: RestTimerProps) {
  const [duration, setDuration] = useState(defaultSeconds);
  const [remaining, setRemaining] = useState(defaultSeconds);
  const [running, setRunning] = useState(false);
  const [doneMessage, setDoneMessage] = useState('');

  useEffect(() => {
    if (triggerKey > 0 && autoStart) {
      setDuration(defaultSeconds);
      setRemaining(defaultSeconds);
      setRunning(true);
      setDoneMessage('');
    }
  }, [triggerKey, autoStart, defaultSeconds]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setDoneMessage('Rest complete. Next set!');
          onFinished();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, onFinished]);

  const startPreset = (secs: number) => {
    setDuration(secs);
    setRemaining(secs);
    setRunning(true);
    setDoneMessage('');
  };

  const adjust = (delta: number) => {
    setRemaining((prev) => {
      const next = Math.max(0, prev + delta);
      if (next > duration) setDuration(next);
      return next;
    });
    setDoneMessage('');
  };

  const toggle = () => {
    if (remaining === 0) {
      setRemaining(duration);
      setRunning(true);
      setDoneMessage('');
    } else {
      setRunning((r) => !r);
    }
  };

  const reset = () => {
    setRunning(false);
    setRemaining(duration);
    setDoneMessage('');
  };

  const progress = duration > 0 ? Math.max(0, Math.min(100, (remaining / duration) * 100)) : 0;

  return (
    <section class="timer-card" aria-label="Rest timer">
      <div class="timer-top">
        <div class="timer-readout-group">
          <span class="timer-label">Rest Timer</span>
          <span class={`timer-value ${remaining === 0 ? 'timer-done' : ''}`}>
            {formatTime(remaining)}
          </span>
        </div>

        <div class="timer-controls">
          <button type="button" class="btn btn-sm btn-secondary" onClick={() => adjust(-15)} aria-label="Subtract 15 seconds">
            -15s
          </button>
          <button type="button" class="btn btn-sm btn-primary" onClick={toggle}>
            {running ? 'Pause' : remaining === 0 ? 'Restart' : 'Start'}
          </button>
          <button type="button" class="btn btn-sm btn-secondary" onClick={() => adjust(15)} aria-label="Add 15 seconds">
            +15s
          </button>
          <button type="button" class="btn btn-sm btn-ghost" onClick={reset} aria-label="Reset timer">
            Reset
          </button>
        </div>
      </div>

      <div class="timer-progress-track" aria-hidden="true">
        <div class="timer-progress-fill" style={{ width: `${progress}%` }} />
      </div>

      <div class="timer-presets">
        {PRESETS.map((secs) => (
          <button
            key={secs}
            type="button"
            class={`chip ${duration === secs && running ? 'chip-active' : ''}`}
            onClick={() => startPreset(secs)}
          >
            {secs}s
          </button>
        ))}
        {doneMessage && (
          <span class="timer-status" role="status" aria-live="polite">
            {doneMessage}
          </span>
        )}
      </div>
    </section>
  );
}
