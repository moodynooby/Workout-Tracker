import { useEffect, useState } from 'preact/hooks';
import type { Exercise } from '../types';

interface ExerciseCardProps {
  exercise: Exercise;
  onIncrementSet: () => void;
  onDecrementSet: () => void;
  onUpdatePr: (newPr: number) => void;
  onView3d?: (exercise: Exercise) => void;
}

export function ExerciseCard({
  exercise,
  onIncrementSet,
  onDecrementSet,
  onUpdatePr,
  onView3d,
}: ExerciseCardProps) {
  const [prDraft, setPrDraft] = useState(String(exercise.pr));
  const [justUpdatedPr, setJustUpdatedPr] = useState(false);

  useEffect(() => {
    setPrDraft(String(exercise.pr));
  }, [exercise.pr]);

  const setsLeft = Math.max(0, exercise.sets - exercise.completedSets);
  const isComplete = exercise.completedSets >= exercise.sets;

  const commitPr = (rawValue: string) => {
    const parsed = Number.parseFloat(rawValue);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      const rounded = Math.round(parsed * 10) / 10;
      if (rounded !== exercise.pr) {
        onUpdatePr(rounded);
        setJustUpdatedPr(true);
        window.setTimeout(() => setJustUpdatedPr(false), 700);
      }
      setPrDraft(String(rounded));
    } else {
      setPrDraft(String(exercise.pr));
    }
  };

  const stepPr = (delta: number) => {
    const next = Math.max(0, Math.round((exercise.pr + delta) * 10) / 10);
    onUpdatePr(next);
    setJustUpdatedPr(true);
    window.setTimeout(() => setJustUpdatedPr(false), 700);
  };

  return (
    <article class={`exercise-card ${isComplete ? 'exercise-card-done' : ''}`}>
      <div class="exercise-header">
        <div class="exercise-title-group">
          <h2 class="exercise-name">{exercise.name}</h2>
          <span class="exercise-target">
            {exercise.sets} {exercise.sets === 1 ? 'set' : 'sets'} × {exercise.reps} reps
          </span>
        </div>

        {onView3d && (
          <button
            type="button"
            class="btn btn-sm btn-3d"
            onClick={() => onView3d(exercise)}
            aria-label={`View 3D form for ${exercise.name}`}
          >
            3D Form
          </button>
        )}
      </div>

      <div class="set-row">
        <button
          type="button"
          class="btn btn-icon btn-danger-soft"
          onClick={onDecrementSet}
          disabled={exercise.completedSets <= 0}
          aria-label={`Remove completed set for ${exercise.name}`}
        >
          −
        </button>

        <div class="set-status">
          <div class="set-pips" aria-hidden="true">
            {Array.from({ length: exercise.sets }).map((_, idx) => (
              <span
                key={idx}
                class={`set-pip ${idx < exercise.completedSets ? 'set-pip-filled' : ''}`}
              />
            ))}
          </div>
          <span class="set-counter-text">
            {isComplete
              ? `Done (${exercise.completedSets}/${exercise.sets})`
              : `${setsLeft} ${setsLeft === 1 ? 'set' : 'sets'} left`}
          </span>
        </div>

        <button
          type="button"
          class="btn btn-icon btn-primary"
          onClick={onIncrementSet}
          aria-label={`Complete set for ${exercise.name}`}
        >
          +
        </button>
      </div>

      <div class={`pr-row ${justUpdatedPr ? 'pr-row-flash' : ''}`}>
        <label class="pr-label" for={`pr-${exercise.id}`}>
          PR (KG)
        </label>
        <div class="pr-controls">
          <button
            type="button"
            class="btn btn-sm btn-secondary"
            onClick={() => stepPr(-2.5)}
            disabled={exercise.pr <= 0}
            aria-label={`Decrease PR for ${exercise.name} by 2.5 kg`}
          >
            −2.5
          </button>
          <input
            id={`pr-${exercise.id}`}
            type="text"
            inputMode="decimal"
            class="pr-input"
            value={prDraft}
            onInput={(e) => setPrDraft((e.target as HTMLInputElement).value)}
            onBlur={(e) => commitPr((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
          <button
            type="button"
            class="btn btn-sm btn-secondary"
            onClick={() => stepPr(2.5)}
            aria-label={`Increase PR for ${exercise.name} by 2.5 kg`}
          >
            +2.5
          </button>
        </div>
      </div>
    </article>
  );
}
