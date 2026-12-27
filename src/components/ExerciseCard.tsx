import { useEffect, useRef, useState } from 'preact/hooks';
import type { Exercise, WeightUnit } from '../types';
import { formatWeightLabel, formatWeightValue, toKg } from '../utils/units';

interface ExerciseCardProps {
  exercise: Exercise;
  unit: WeightUnit;
  weightStep: number;
  defaultRestSeconds?: number;
  isNextUp: boolean;
  collapseWhenDone: boolean;
  onIncrementSet: () => void;
  onDecrementSet: () => void;
  onSetCompletedCount: (count: number) => void;
  onUpdatePr: (newPrKg: number) => void;
  onUpdateWorkingWeight: (weightKg: number | undefined) => void;
  onUpdateDetails: (patch: Partial<Pick<Exercise, 'restSeconds' | 'notes'>>) => void;
  onStartRest: (seconds: number, label: string) => void;
  onOpenPlateCalculator?: (weightKg: number, exerciseName: string) => void;
}

export function ExerciseCard({
  exercise,
  unit,
  weightStep,
  defaultRestSeconds,
  isNextUp,
  collapseWhenDone,
  onIncrementSet,
  onDecrementSet,
  onSetCompletedCount,
  onUpdatePr,
  onUpdateWorkingWeight,
  onUpdateDetails,
  onStartRest,
  onOpenPlateCalculator,
}: ExerciseCardProps) {
  const isComplete = exercise.completedSets >= exercise.sets;
  const bonusSets = Math.max(0, exercise.completedSets - exercise.sets);
  const setsLeft = Math.max(0, exercise.sets - exercise.completedSets);
  const isTimed = exercise.mode === 'time';

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [expandedDone, setExpandedDone] = useState(false);
  const [prDraftKg, setPrDraftKg] = useState(exercise.pr);
  const [prInputText, setPrInputText] = useState(String(formatWeightValue(exercise.pr, unit)));
  const [workInputText, setWorkInputText] = useState(
    exercise.workingWeight !== undefined ? String(formatWeightValue(exercise.workingWeight, unit)) : ''
  );
  const [justUpdatedPr, setJustUpdatedPr] = useState(false);

  const flashTimerRef = useRef<number | null>(null);
  const prCommitTimerRef = useRef<number | null>(null);
  const prDraftRef = useRef(exercise.pr);
  const lastCommittedPrRef = useRef(exercise.pr);
  const onUpdatePrRef = useRef(onUpdatePr);
  onUpdatePrRef.current = onUpdatePr;

  useEffect(() => {
    setPrDraftKg(exercise.pr);
    prDraftRef.current = exercise.pr;
    lastCommittedPrRef.current = exercise.pr;
    setPrInputText(String(formatWeightValue(exercise.pr, unit)));
  }, [exercise.pr, unit]);

  useEffect(() => {
    setWorkInputText(
      exercise.workingWeight !== undefined ? String(formatWeightValue(exercise.workingWeight, unit)) : ''
    );
  }, [exercise.workingWeight, unit]);

  useEffect(() => {
    if (!isComplete) {
      setExpandedDone(false);
    }
  }, [isComplete]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      if (prCommitTimerRef.current !== null) {
        window.clearTimeout(prCommitTimerRef.current);
        if (prDraftRef.current !== lastCommittedPrRef.current) {
          onUpdatePrRef.current(prDraftRef.current);
        }
      }
    };
  }, []);

  const triggerFlash = () => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    setJustUpdatedPr(true);
    flashTimerRef.current = window.setTimeout(() => {
      setJustUpdatedPr(false);
      flashTimerRef.current = null;
    }, 700);
  };

  // Debounce rapid +/- PR step taps so only the settled PR is logged to prLog
  const schedulePrCommit = (nextKg: number) => {
    const safeKg = Math.max(0, Math.round(nextKg * 100) / 100);
    setPrDraftKg(safeKg);
    prDraftRef.current = safeKg;
    setPrInputText(String(formatWeightValue(safeKg, unit)));
    triggerFlash();

    if (prCommitTimerRef.current !== null) window.clearTimeout(prCommitTimerRef.current);
    prCommitTimerRef.current = window.setTimeout(() => {
      prCommitTimerRef.current = null;
      if (prDraftRef.current !== lastCommittedPrRef.current) {
        lastCommittedPrRef.current = prDraftRef.current;
        onUpdatePr(prDraftRef.current);
      }
    }, 750);
  };

  const commitPrInput = (rawValue: string) => {
    if (prCommitTimerRef.current !== null) {
      window.clearTimeout(prCommitTimerRef.current);
      prCommitTimerRef.current = null;
    }
    const parsed = Number.parseFloat(rawValue);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      const nextKg = toKg(parsed, unit);
      setPrDraftKg(nextKg);
      prDraftRef.current = nextKg;
      setPrInputText(String(formatWeightValue(nextKg, unit)));
      if (nextKg !== lastCommittedPrRef.current) {
        lastCommittedPrRef.current = nextKg;
        onUpdatePr(nextKg);
        triggerFlash();
      }
    } else {
      setPrInputText(String(formatWeightValue(prDraftKg, unit)));
    }
  };

  const commitWorkInput = (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setWorkInputText('');
      if (exercise.workingWeight !== undefined) {
        onUpdateWorkingWeight(undefined);
      }
      return;
    }
    const parsed = Number.parseFloat(trimmed);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      const nextKg = toKg(parsed, unit);
      onUpdateWorkingWeight(nextKg);
      setWorkInputText(String(formatWeightValue(nextKg, unit)));
    } else {
      setWorkInputText(
        exercise.workingWeight !== undefined ? String(formatWeightValue(exercise.workingWeight, unit)) : ''
      );
    }
  };

  const stepPr = (deltaInUnit: number) => {
    const currentInUnit = formatWeightValue(prDraftKg, unit);
    const nextInUnit = Math.max(0, Math.round((currentInUnit + deltaInUnit) * 100) / 100);
    schedulePrCommit(toKg(nextInUnit, unit));
  };

  const stepWork = (deltaInUnit: number) => {
    const currentInUnit = formatWeightValue(exercise.workingWeight ?? 0, unit);
    const nextInUnit = Math.max(0, Math.round((currentInUnit + deltaInUnit) * 100) / 100);
    const nextKg = toKg(nextInUnit, unit);
    onUpdateWorkingWeight(nextKg);
    setWorkInputText(String(formatWeightValue(nextKg, unit)));
  };

  const isCollapsed = isComplete && collapseWhenDone && !expandedDone;
  const targetText = isTimed
    ? `${exercise.sets} ${exercise.sets === 1 ? 'round' : 'rounds'} × ${exercise.reps} min`
    : `${exercise.sets} ${exercise.sets === 1 ? 'set' : 'sets'} × ${exercise.reps} reps`;

  return (
    <article
      class={`exercise-card ${isComplete ? 'exercise-card-done' : ''} ${isNextUp && !isComplete ? 'exercise-card-next' : ''} ${isCollapsed ? 'exercise-card-collapsed' : ''}`}
    >
      <div class="exercise-header">
        <div class="exercise-title-group">
          <div class="exercise-name-row">
            <h2 class="exercise-name">{exercise.name}</h2>
            {isComplete && (
              <span class="done-badge" aria-label="Completed">
                ✓ {bonusSets > 0 ? `+${bonusSets}` : 'Done'}
              </span>
            )}
            {isNextUp && !isComplete && (
              <span class="next-badge">Next</span>
            )}
          </div>
          <span class="exercise-target">{targetText}</span>
        </div>

        <div class="exercise-header-right">
          <div class="exercise-icons" aria-hidden="true">
            <img class="exercise-icon" src={`./icons/${exercise.iconId}.png`} alt="" width="34" height="34" loading="lazy" />
            {exercise.iconAlt && (
              <img class="exercise-icon" src={`./icons/${exercise.iconAlt}.png`} alt="" width="34" height="34" loading="lazy" />
            )}
          </div>
          {isComplete && collapseWhenDone && (
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              onClick={() => setExpandedDone((v) => !v)}
              aria-expanded={expandedDone}
              aria-label={expandedDone ? `Collapse ${exercise.name}` : `Expand ${exercise.name}`}
            >
              {expandedDone ? 'Hide' : 'Show'}
            </button>
          )}
        </div>
      </div>

      {!isCollapsed && (
        <>
          {exercise.notes && (
            <p class="exercise-note">{exercise.notes}</p>
          )}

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
              <div class="set-pips" role="group" aria-label={`Jump to set count for ${exercise.name}`}>
                {Array.from({ length: exercise.sets }).map((_, idx) => {
                  const filled = idx < exercise.completedSets;
                  return (
                    <button
                      key={idx}
                      type="button"
                      class={`set-pip ${filled ? 'set-pip-filled' : ''}`}
                      onClick={() => onSetCompletedCount(filled && idx === exercise.completedSets - 1 ? idx : idx + 1)}
                      aria-label={`Set ${idx + 1} ${filled ? 'completed' : 'incomplete'}`}
                      aria-pressed={filled}
                    />
                  );
                })}
                {bonusSets > 0 && (
                  <span class="bonus-pip" aria-label={`${bonusSets} extra bonus sets`}>
                    +{bonusSets}
                  </span>
                )}
              </div>
              <span class="set-counter-text">
                {isComplete
                  ? bonusSets > 0
                    ? `Done (${exercise.completedSets}/${exercise.sets} · +${bonusSets} bonus)`
                    : `Done (${exercise.completedSets}/${exercise.sets})`
                  : `${setsLeft} ${setsLeft === 1 ? (isTimed ? 'round' : 'set') : isTimed ? 'rounds' : 'sets'} left`}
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

          <div class="card-meta-bar">
            <button
              type="button"
              class={`meta-pill meta-pill-pr ${justUpdatedPr ? 'pr-row-flash' : ''}`}
              aria-expanded={detailsOpen}
              aria-controls={`details-${exercise.id}`}
              onClick={() => setDetailsOpen((o) => !o)}
            >
              {prDraftKg > 0 ? `PR: ${formatWeightLabel(prDraftKg, unit)}` : 'Set PR'}
            </button>

            {exercise.workingWeight !== undefined && exercise.workingWeight > 0 && (
              <button
                type="button"
                class="meta-pill"
                aria-expanded={detailsOpen}
                aria-controls={`details-${exercise.id}`}
                onClick={() => setDetailsOpen((o) => !o)}
              >
                Work: {formatWeightLabel(exercise.workingWeight, unit)}
              </button>
            )}

            {(exercise.restSeconds ?? defaultRestSeconds) ? (
              <button
                type="button"
                class="meta-pill"
                onClick={() => onStartRest(exercise.restSeconds ?? defaultRestSeconds!, exercise.name)}
                aria-label={`Start ${exercise.restSeconds ?? defaultRestSeconds} second rest for ${exercise.name}`}
              >
                Rest {exercise.restSeconds ?? defaultRestSeconds}s
              </button>
            ) : null}

            {onOpenPlateCalculator && !isTimed && (
              <button
                type="button"
                class="meta-pill"
                onClick={() => onOpenPlateCalculator(exercise.workingWeight || exercise.pr || 20, exercise.name)}
                aria-label={`Open plate calculator for ${exercise.name}`}
              >
                Plates
              </button>
            )}

            {exercise.completedSets > 0 && (
              <button
                type="button"
                class="meta-pill"
                onClick={() => onSetCompletedCount(0)}
                aria-label={`Reset completed sets for ${exercise.name}`}
              >
                Reset
              </button>
            )}

            <button
              type="button"
              class="meta-pill meta-pill-toggle"
              aria-expanded={detailsOpen}
              aria-controls={`details-${exercise.id}`}
              onClick={() => setDetailsOpen((o) => !o)}
            >
              {detailsOpen ? 'Close' : 'Weights / Notes'}
            </button>
          </div>

          {detailsOpen && (
            <div id={`details-${exercise.id}`} class="exercise-details">
              <div class={`pr-row ${justUpdatedPr ? 'pr-row-flash' : ''}`}>
                <label class="pr-label" for={`pr-${exercise.id}`}>
                  PR ({unit.toUpperCase()})
                </label>
                <div class="pr-controls">
                  <button
                    type="button"
                    class="btn btn-sm btn-secondary"
                    onClick={() => stepPr(-weightStep)}
                    disabled={prDraftKg <= 0}
                    aria-label={`Decrease PR for ${exercise.name} by ${weightStep} ${unit}`}
                  >
                    −{weightStep}
                  </button>
                  <input
                    id={`pr-${exercise.id}`}
                    type="text"
                    inputMode="decimal"
                    class="pr-input"
                    value={prInputText}
                    onInput={(e) => setPrInputText((e.target as HTMLInputElement).value)}
                    onBlur={(e) => commitPrInput((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                  />
                  <button
                    type="button"
                    class="btn btn-sm btn-secondary"
                    onClick={() => stepPr(weightStep)}
                    aria-label={`Increase PR for ${exercise.name} by ${weightStep} ${unit}`}
                  >
                    +{weightStep}
                  </button>
                </div>
              </div>

              <div class="pr-row">
                <label class="work-label" for={`work-${exercise.id}`}>
                  Working ({unit.toUpperCase()})
                </label>
                <div class="pr-controls">
                  <button
                    type="button"
                    class="btn btn-sm btn-secondary"
                    onClick={() => stepWork(-weightStep)}
                    disabled={(exercise.workingWeight ?? 0) <= 0}
                    aria-label={`Decrease working weight for ${exercise.name} by ${weightStep} ${unit}`}
                  >
                    −{weightStep}
                  </button>
                  <input
                    id={`work-${exercise.id}`}
                    type="text"
                    inputMode="decimal"
                    class="pr-input"
                    placeholder="—"
                    value={workInputText}
                    onInput={(e) => setWorkInputText((e.target as HTMLInputElement).value)}
                    onBlur={(e) => commitWorkInput((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                  />
                  <button
                    type="button"
                    class="btn btn-sm btn-secondary"
                    onClick={() => stepWork(weightStep)}
                    aria-label={`Increase working weight for ${exercise.name} by ${weightStep} ${unit}`}
                  >
                    +{weightStep}
                  </button>
                </div>
              </div>

              <div class="details-extra-grid">
                <div class="field-group">
                  <label for={`rest-${exercise.id}`}>Custom rest (s)</label>
                  <input
                    id={`rest-${exercise.id}`}
                    type="number"
                    min="15"
                    max="600"
                    step="15"
                    class="text-input compact-input"
                    placeholder={defaultRestSeconds ? `Default (${defaultRestSeconds}s)` : 'Default'}
                    value={exercise.restSeconds ?? ''}
                    onChange={(e) => {
                      const v = (e.target as HTMLInputElement).value.trim();
                      onUpdateDetails({
                        restSeconds: v ? Math.min(600, Math.max(15, parseInt(v, 10) || 90)) : undefined,
                      });
                    }}
                  />
                </div>
                <div class="field-group flex-1">
                  <label for={`notes-${exercise.id}`}>Cue / Note</label>
                  <input
                    id={`notes-${exercise.id}`}
                    type="text"
                    maxLength={240}
                    class="text-input compact-input"
                    placeholder="Seat height, pin, grip..."
                    value={exercise.notes ?? ''}
                    onChange={(e) => {
                      const v = (e.target as HTMLInputElement).value.trim();
                      onUpdateDetails({ notes: v || undefined });
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </article>
  );
}
