import { useEffect, useRef, useState } from 'preact/hooks';
import {
  cacheExerciseOffline,
  isExerciseCachedOffline,
  type CatalogExercise,
  type CatalogMistake,
} from '../data/catalog3d';
import { ExercisePlayer, type Sex } from '../player';

interface Exercise3DViewerProps {
  exercise: CatalogExercise;
  sex: Sex;
  onChangeSex: (sex: Sex) => void;
  onCached?: () => void;
}

const SPEEDS = [0.5, 1, 1.5] as const;

export function Exercise3DViewer({ exercise, sex, onChangeSex, onCached }: Exercise3DViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playerRef = useRef<ExercisePlayer | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [frame, setFrame] = useState(0);
  const [totalFrames, setTotalFrames] = useState(exercise.frames || 120);
  const [selectedMuscle, setSelectedMuscle] = useState(0);
  const [activeMistake, setActiveMistake] = useState<CatalogMistake | null>(null);
  const [showWrongForm, setShowWrongForm] = useState(true);
  const [offlineReady, setOfflineReady] = useState(false);
  const [caching, setCaching] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void isExerciseCachedOffline(exercise.id, sex).then((ok) => {
      if (!cancelled) setOfflineReady(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [exercise.id, sex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const player = new ExercisePlayer(canvas, {
      data: './3d-data',
      accent: 0x14b8a6,
      onFrame: (nextFrame) => setFrame(nextFrame),
      onMuscle: (muscleIdx) => {
        setSelectedMuscle((prev) => {
          const next = prev === muscleIdx ? 0 : muscleIdx;
          player.select(next);
          return next;
        });
      },
    });
    playerRef.current = player;

    return () => {
      player.dispose();
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    let cancelled = false;
    setLoading(true);
    setError('');
    setSelectedMuscle(0);
    setActiveMistake(null);
    setShowWrongForm(true);

    const shares = exercise.muscles.map((m) => m.share);
    player
      .load(exercise.id, sex, shares)
      .then(() => {
        if (cancelled) return;
        setTotalFrames(Math.max(1, player.frames));
        player.speed = speed;
        player.play();
        setPlaying(true);
        setLoading(false);
        void isExerciseCachedOffline(exercise.id, sex).then((ok) => {
          if (!cancelled) setOfflineReady(ok);
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if ((err as { name?: string })?.name === 'AbortError') return;
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        setError(
          offline
            ? 'This exercise is not cached for offline viewing yet. Connect to the internet once to download it.'
            : 'Could not load 3D model for this exercise.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [exercise.id, sex]);

  const togglePlay = () => {
    const player = playerRef.current;
    if (!player) return;
    if (playing) {
      player.pause();
      setPlaying(false);
    } else {
      player.play();
      setPlaying(true);
    }
  };

  const handleSpeed = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (playerRef.current) {
      playerRef.current.speed = nextSpeed;
    }
  };

  const handleScrub = (nextFrame: number) => {
    const player = playerRef.current;
    if (!player) return;
    player.pause();
    setPlaying(false);
    player.seek(nextFrame);
    setFrame(nextFrame);
  };

  const handleSelectMuscle = (muscleIdx: number) => {
    const player = playerRef.current;
    if (!player) return;
    const next = selectedMuscle === muscleIdx ? 0 : muscleIdx;
    setSelectedMuscle(next);
    player.select(next);
  };

  const handleSelectMistake = (mistake: CatalogMistake | null) => {
    const player = playerRef.current;
    if (!player) return;
    if (!mistake || activeMistake?.id === mistake.id) {
      setActiveMistake(null);
      setShowWrongForm(true);
      player.compare(null);
      return;
    }
    setActiveMistake(mistake);
    setShowWrongForm(true);
    player.compare({ id: mistake.id, region: mistake.region }, true);
  };

  const handleToggleWrongGood = (wrong: boolean) => {
    const player = playerRef.current;
    if (!player || !activeMistake) return;
    setShowWrongForm(wrong);
    player.compare({ id: activeMistake.id, region: activeMistake.region }, wrong);
  };

  const handleDownloadOffline = async () => {
    setCaching(true);
    try {
      await cacheExerciseOffline(exercise.id, sex);
      setOfflineReady(true);
      onCached?.();
    } catch {
      setError('Failed to cache exercise for offline use. Check your connection.');
    } finally {
      setCaching(false);
    }
  };

  return (
    <div class="viewer3d">
      <div class="viewer3d-stage">
        <canvas
          ref={canvasRef}
          class="viewer3d-canvas"
          aria-label={`Interactive 3D demonstration of ${exercise.name}`}
        />

        <div class="viewer3d-overlay-top">
          <div class="viewer3d-sex-toggle" role="group" aria-label="Body model">
            <button
              type="button"
              class={`chip chip-sm ${sex === 'male' ? 'chip-active' : ''}`}
              onClick={() => onChangeSex('male')}
            >
              Male
            </button>
            <button
              type="button"
              class={`chip chip-sm ${sex === 'female' ? 'chip-active' : ''}`}
              onClick={() => onChangeSex('female')}
            >
              Female
            </button>
          </div>

          {offlineReady ? (
            <span class="badge badge-offline">Offline Ready</span>
          ) : (
            <button
              type="button"
              class="btn btn-sm btn-secondary"
              disabled={caching}
              onClick={() => void handleDownloadOffline()}
            >
              {caching ? 'Caching...' : 'Save Offline'}
            </button>
          )}
        </div>

        {loading && (
          <div class="viewer3d-status" role="status">
            Loading 3D animation...
          </div>
        )}

        {error && !loading && (
          <div class="viewer3d-status viewer3d-error" role="alert">
            {error}
          </div>
        )}
      </div>

      <div class="viewer3d-playback">
        <button type="button" class="btn btn-sm btn-primary" onClick={togglePlay}>
          {playing ? 'Pause' : 'Play'}
        </button>

        <input
          type="range"
          min={0}
          max={Math.max(1, totalFrames - 1)}
          value={frame}
          class="viewer3d-scrubber"
          aria-label="Animation frame"
          onInput={(e) => handleScrub(Number((e.target as HTMLInputElement).value))}
        />

        <div class="viewer3d-speeds" role="group" aria-label="Playback speed">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              class={`chip chip-sm ${speed === s ? 'chip-active' : ''}`}
              onClick={() => handleSpeed(s)}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>

      {exercise.muscles.length > 0 && (
        <div class="viewer3d-section">
          <div class="viewer3d-section-label">Target Muscles (tap to isolate)</div>
          <div class="viewer3d-chips">
            {exercise.muscles.map((m, idx) => {
              const muscleNum = idx + 1;
              const isSelected = selectedMuscle === muscleNum;
              return (
                <button
                  key={m.name}
                  type="button"
                  class={`chip chip-sm ${isSelected ? 'chip-active' : ''}`}
                  onClick={() => handleSelectMuscle(muscleNum)}
                >
                  {m.name} ({Math.round(m.share * 100)}%)
                </button>
              );
            })}
          </div>
        </div>
      )}

      {exercise.mistakes.length > 0 && (
        <div class="viewer3d-section">
          <div class="viewer3d-section-label">Form Mistakes</div>
          <div class="viewer3d-chips">
            {exercise.mistakes.map((m) => (
              <button
                key={m.id}
                type="button"
                class={`chip chip-sm ${activeMistake?.id === m.id ? 'chip-active' : ''}`}
                onClick={() => handleSelectMistake(m)}
              >
                {m.label}
              </button>
            ))}
          </div>

          {activeMistake && (
            <div class="viewer3d-compare">
              <button
                type="button"
                class={`btn btn-sm ${showWrongForm ? 'btn-danger' : 'btn-secondary'}`}
                onClick={() => handleToggleWrongGood(true)}
              >
                Mistake Form
              </button>
              <button
                type="button"
                class={`btn btn-sm ${!showWrongForm ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => handleToggleWrongGood(false)}
              >
                Correct Form
              </button>
              <button
                type="button"
                class="btn btn-sm btn-ghost"
                onClick={() => handleSelectMistake(null)}
              >
                Reset View
              </button>
            </div>
          )}
        </div>
      )}

      <p class="viewer3d-hint">Drag to rotate 360° • Scroll/pinch to zoom • Tap a muscle to focus</p>
    </div>
  );
}
