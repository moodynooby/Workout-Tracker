import { useEffect, useRef, useState } from 'preact/hooks';
import { formatClock } from '../utils/units';

interface RestTimerProps {
  defaultSeconds: number;
  triggerKey: number;
  triggerSeconds?: number;
  triggerLabel?: string;
  autoStart?: boolean;
  hidden?: boolean;
  onFinished: () => void;
  onReturnToWorkout?: () => void;
}

interface PersistedRestTimer {
  endAt: number | null;
  duration: number;
  remaining: number;
  running: boolean;
  activeLabel: string;
  doneMessage: string;
}

const PRESETS = [60, 90, 120, 180];
const BASE_TITLE = 'Workout Tracker';
const REST_TIMER_STORAGE_KEY = 'workoutTracker.restTimer';

function loadPersistedTimer(defaultSeconds: number): PersistedRestTimer {
  const fallback: PersistedRestTimer = {
    endAt: null,
    duration: defaultSeconds,
    remaining: defaultSeconds,
    running: false,
    activeLabel: '',
    doneMessage: '',
  };
  try {
    const raw = localStorage.getItem(REST_TIMER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedRestTimer>;
    const duration =
      typeof parsed.duration === 'number' && Number.isFinite(parsed.duration) && parsed.duration > 0
        ? Math.round(parsed.duration)
        : defaultSeconds;
    const activeLabel = typeof parsed.activeLabel === 'string' ? parsed.activeLabel : '';

    if (
      parsed.running === true &&
      typeof parsed.endAt === 'number' &&
      Number.isFinite(parsed.endAt)
    ) {
      const msLeft = parsed.endAt - Date.now();
      if (msLeft > 0) {
        return {
          endAt: parsed.endAt,
          duration,
          remaining: Math.ceil(msLeft / 1000),
          running: true,
          activeLabel,
          doneMessage: '',
        };
      }
      return {
        endAt: null,
        duration,
        remaining: 0,
        running: false,
        activeLabel,
        doneMessage: 'Rest complete. Next set!',
      };
    }

    const remaining =
      typeof parsed.remaining === 'number' && Number.isFinite(parsed.remaining) && parsed.remaining >= 0
        ? Math.round(parsed.remaining)
        : duration;
    const doneMessage = typeof parsed.doneMessage === 'string' ? parsed.doneMessage : '';
    return {
      endAt: null,
      duration,
      remaining,
      running: false,
      activeLabel,
      doneMessage,
    };
  } catch {
    return fallback;
  }
}

export function RestTimer({
  defaultSeconds,
  triggerKey,
  triggerSeconds,
  triggerLabel,
  hidden = false,
  onFinished,
  onReturnToWorkout,
}: RestTimerProps) {
  const initialRef = useRef<PersistedRestTimer | null>(null);
  if (initialRef.current === null) {
    initialRef.current = loadPersistedTimer(defaultSeconds);
  }
  const initial = initialRef.current;

  const [duration, setDuration] = useState(initial.duration);
  const [remaining, setRemaining] = useState(initial.remaining);
  const [running, setRunning] = useState(initial.running);
  const [doneMessage, setDoneMessage] = useState(initial.doneMessage);
  const [activeLabel, setActiveLabel] = useState(initial.activeLabel);
  const [endAt, setEndAt] = useState<number | null>(initial.endAt);
  const [expanded, setExpanded] = useState(false);

  const endAtRef = useRef<number | null>(initial.endAt);
  endAtRef.current = endAt;
  const prevTriggerKeyRef = useRef(triggerKey);
  const prevDefaultSecondsRef = useRef(defaultSeconds);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  // Persist timer state so reloads and tab switches keep the countdown intact
  useEffect(() => {
    const payload: PersistedRestTimer = {
      endAt,
      duration,
      remaining,
      running,
      activeLabel,
      doneMessage,
    };
    try {
      localStorage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [endAt, duration, remaining, running, activeLabel, doneMessage]);

  // Keep idle timer in sync only when defaultRestSeconds actually changes
  useEffect(() => {
    const prevDefault = prevDefaultSecondsRef.current;
    prevDefaultSecondsRef.current = defaultSeconds;
    if (prevDefault === defaultSeconds) return;
    if (
      !running &&
      endAtRef.current === null &&
      !doneMessage &&
      remaining === prevDefault &&
      duration === prevDefault
    ) {
      setDuration(defaultSeconds);
      setRemaining(defaultSeconds);
    }
  }, [defaultSeconds, running, doneMessage, remaining, duration]);

  // Only start/restart when triggerKey strictly increases (never on remount or unrelated re-renders)
  useEffect(() => {
    if (triggerKey <= prevTriggerKeyRef.current) {
      prevTriggerKeyRef.current = triggerKey;
      return;
    }
    prevTriggerKeyRef.current = triggerKey;
    const secs = triggerSeconds && triggerSeconds > 0 ? triggerSeconds : defaultSeconds;
    const nextEndAt = Date.now() + secs * 1000;
    setDuration(secs);
    setRemaining(secs);
    setActiveLabel(triggerLabel ?? '');
    endAtRef.current = nextEndAt;
    setEndAt(nextEndAt);
    setRunning(true);
    setDoneMessage('');
  }, [triggerKey, triggerSeconds, triggerLabel, defaultSeconds]);

  // Timestamp-based countdown so mobile screen lock / background tabs don't drift
  useEffect(() => {
    if (!running) {
      document.title = doneMessage ? `Done! · ${BASE_TITLE}` : BASE_TITLE;
      return;
    }

    const tick = () => {
      if (endAtRef.current === null) return;
      const msLeft = endAtRef.current - Date.now();
      if (msLeft <= 0) {
        endAtRef.current = null;
        setEndAt(null);
        setRemaining(0);
        setRunning(false);
        setDoneMessage('Rest complete. Next set!');
        document.title = `Done! · ${BASE_TITLE}`;
        onFinishedRef.current();
        return;
      }
      const nextSecs = Math.ceil(msLeft / 1000);
      setRemaining(nextSecs);
      document.title = `${formatClock(nextSecs)} · Rest | ${BASE_TITLE}`;
    };

    tick();
    const id = window.setInterval(tick, 250);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [running, doneMessage]);

  useEffect(() => {
    return () => {
      document.title = BASE_TITLE;
    };
  }, []);

  const startPreset = (secs: number) => {
    const nextEndAt = Date.now() + secs * 1000;
    setDuration(secs);
    setRemaining(secs);
    setActiveLabel('');
    endAtRef.current = nextEndAt;
    setEndAt(nextEndAt);
    setRunning(true);
    setDoneMessage('');
  };

  const adjust = (delta: number) => {
    const next = Math.max(0, remaining + delta);
    if (next > duration) setDuration(next);
    setRemaining(next);
    if (next === 0) {
      endAtRef.current = null;
      setEndAt(null);
      setRunning(false);
      setDoneMessage('');
      return;
    }
    if (running) {
      const nextEndAt = Date.now() + next * 1000;
      endAtRef.current = nextEndAt;
      setEndAt(nextEndAt);
    }
    setDoneMessage('');
  };

  const toggle = () => {
    if (running) {
      const msLeft = endAtRef.current ? Math.max(0, endAtRef.current - Date.now()) : remaining * 1000;
      setRemaining(Math.ceil(msLeft / 1000));
      endAtRef.current = null;
      setEndAt(null);
      setRunning(false);
      return;
    }
    const base = remaining === 0 ? duration : remaining;
    const nextEndAt = Date.now() + base * 1000;
    setRemaining(base);
    endAtRef.current = nextEndAt;
    setEndAt(nextEndAt);
    setRunning(true);
    setDoneMessage('');
  };

  const reset = () => {
    endAtRef.current = null;
    setEndAt(null);
    setRunning(false);
    setRemaining(defaultSeconds);
    setDuration(defaultSeconds);
    setActiveLabel('');
    setDoneMessage('');
  };

  const actionsRef = useRef({ toggle, reset, adjust });
  actionsRef.current = { toggle, reset, adjust };

  useEffect(() => {
    if (hidden) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) actionsRef.current.toggle();
      } else if (e.key === 'r' || e.key === 'R') {
        if (!e.repeat) actionsRef.current.reset();
      } else if (e.key === '[') {
        actionsRef.current.adjust(-15);
      } else if (e.key === ']') {
        actionsRef.current.adjust(15);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [hidden]);

  const presets = Array.from(new Set([...PRESETS, defaultSeconds])).sort((a, b) => a - b);
  const progress = duration > 0 ? Math.max(0, Math.min(100, (remaining / duration) * 100)) : 0;

  if (hidden && (running || doneMessage)) {
    const labelText = activeLabel || 'Rest';
    return (
      <div
        class={`timer-mini-bar ${running ? 'timer-mini-bar-running' : ''} ${doneMessage ? 'timer-mini-bar-done' : ''}`}
        role="region"
        aria-label="Active rest timer"
      >
        <button
          type="button"
          class="timer-mini-jump"
          onClick={() => onReturnToWorkout?.()}
          aria-label={
            doneMessage
              ? `${labelText} rest done. Return to workout`
              : `${labelText} ${formatClock(remaining)} remaining. Return to workout`
          }
        >
          <span class="timer-mini-label">{labelText}</span>
          <span class="timer-mini-time" role="timer" aria-live="off">
            {doneMessage ? 'Rest done!' : formatClock(remaining)}
          </span>
        </button>
        {doneMessage ? (
          <button
            type="button"
            class="btn btn-sm btn-secondary timer-mini-action"
            onClick={reset}
          >
            Dismiss
          </button>
        ) : (
          <button
            type="button"
            class="btn btn-sm btn-primary timer-mini-action"
            onClick={toggle}
          >
            {running ? 'Pause' : 'Start'}
          </button>
        )}
      </div>
    );
  }

  return (
    <section
      hidden={hidden}
      style={hidden ? { display: 'none' } : undefined}
      class={`timer-card timer-sticky ${running ? 'timer-running' : ''} ${doneMessage ? 'timer-card-done' : ''}`}
      aria-label="Rest timer"
    >
      <div class="timer-top">
        <div class="timer-readout-group">
          <div class="timer-label-stack">
            <span class="timer-label">
              {activeLabel ? `Rest · ${activeLabel}` : 'Rest Timer'}
            </span>
            {doneMessage && (
              <span class="timer-status" role="status" aria-live="polite">
                {doneMessage}
              </span>
            )}
          </div>
          <span
            class={`timer-value ${remaining === 0 ? 'timer-done' : ''}`}
            role="timer"
            aria-live="off"
          >
            {formatClock(remaining)}
          </span>
        </div>

        <div class="timer-controls">
          <button
            type="button"
            class="btn btn-sm btn-secondary"
            onClick={() => adjust(-15)}
            aria-label="Subtract 15 seconds"
          >
            −15s
          </button>
          <button type="button" class="btn btn-sm btn-primary" onClick={toggle}>
            {running ? 'Pause' : remaining === 0 ? 'Restart' : 'Start'}
          </button>
          <button
            type="button"
            class="btn btn-sm btn-secondary"
            onClick={() => adjust(15)}
            aria-label="Add 15 seconds"
          >
            +15s
          </button>
          <button
            type="button"
            class="btn btn-sm btn-ghost timer-presets-toggle"
            aria-expanded={expanded}
            aria-controls="timer-presets-panel"
            onClick={() => setExpanded((e) => !e)}
            aria-label="Toggle timer presets"
          >
            {expanded ? 'Hide' : 'More'}
          </button>
        </div>
      </div>

      <div class="timer-progress-track" aria-hidden="true">
        <div class="timer-progress-fill" style={{ width: `${progress}%` }} />
      </div>

      {expanded && (
        <div id="timer-presets-panel" class="timer-presets">
          {presets.map((secs) => (
            <button
              key={secs}
              type="button"
              class={`chip ${duration === secs && running ? 'chip-active' : ''}`}
              aria-pressed={duration === secs && running}
              onClick={() => startPreset(secs)}
            >
              {secs}s
            </button>
          ))}
          <button type="button" class="btn btn-sm btn-ghost timer-reset-btn" onClick={reset}>
            Reset
          </button>
        </div>
      )}
    </section>
  );
}
