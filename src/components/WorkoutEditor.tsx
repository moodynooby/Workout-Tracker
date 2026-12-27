import { useEffect, useRef, useState } from 'preact/hooks';
import { AVAILABLE_ICONS, MAX_WORKOUT_SPLITS } from '../data/defaults';
import { makeId, parseImportedState } from '../storage';
import type {
  AppSettings,
  Exercise,
  ExerciseMode,
  ThemePreference,
  WeightUnit,
  WorkoutAppState,
  WorkoutSplit,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface WorkoutEditorProps {
  state: WorkoutAppState;
  onUpdateWorkouts: (workouts: WorkoutSplit[], nextActiveIndex?: number) => void;
  onUpdateSettings: (settings: AppSettings) => void;
  onImportState: (next: WorkoutAppState) => void;
  onResetDefaults: () => void;
  onNotify: (msg: string, undo?: () => void) => void;
}

export function WorkoutEditor({
  state,
  onUpdateWorkouts,
  onUpdateSettings,
  onImportState,
  onResetDefaults,
  onNotify,
}: WorkoutEditorProps) {
  const [selectedSplitIdx, setSelectedSplitIdx] = useState(
    Math.min(state.activeSplitIndex, Math.max(0, state.workouts.length - 1))
  );
  const [expandedExId, setExpandedExId] = useState<string | null>(null);
  const [newSplitName, setNewSplitName] = useState('');
  const [splitNameError, setSplitNameError] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [pendingDeleteSplitIdx, setPendingDeleteSplitIdx] = useState<number | null>(null);
  const [pendingDeleteExIdx, setPendingDeleteExIdx] = useState<number | null>(null);
  const [pendingImport, setPendingImport] = useState<WorkoutAppState | null>(null);
  const [importError, setImportError] = useState('');
  const pendingFocusExIdRef = useRef<string | null>(null);

  // Always clamp index so edits never target an out-of-bounds split after reset/import
  const safeSplitIdx = Math.min(selectedSplitIdx, Math.max(0, state.workouts.length - 1));
  const split = state.workouts[safeSplitIdx];

  useEffect(() => {
    if (safeSplitIdx !== selectedSplitIdx) {
      setSelectedSplitIdx(safeSplitIdx);
    }
  }, [safeSplitIdx, selectedSplitIdx]);

  useEffect(() => {
    const id = pendingFocusExIdRef.current;
    if (!id) return;
    pendingFocusExIdRef.current = null;
    window.requestAnimationFrame(() => {
      const input = document.getElementById(`ex-name-${id}`) as HTMLInputElement | null;
      if (input) {
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        input.focus();
        input.select();
      }
    });
  }, [split?.exercises.length, expandedExId]);

  const updateSplit = (idx: number, updater: (w: WorkoutSplit) => WorkoutSplit) => {
    const next = state.workouts.map((w, i) => (i === idx ? updater(w) : w));
    onUpdateWorkouts(next);
  };

  const addSplit = (e: Event) => {
    e.preventDefault();
    const trimmed = newSplitName.trim();
    if (!trimmed) {
      setSplitNameError('Enter a name for the new split.');
      return;
    }
    if (state.workouts.length >= MAX_WORKOUT_SPLITS) {
      setSplitNameError(`Maximum of ${MAX_WORKOUT_SPLITS} splits reached.`);
      return;
    }
    const next: WorkoutSplit[] = [
      ...state.workouts,
      { id: makeId('split'), name: trimmed.slice(0, 80), exercises: [] },
    ];
    onUpdateWorkouts(next);
    setSelectedSplitIdx(next.length - 1);
    setExpandedExId(null);
    setNewSplitName('');
    setSplitNameError('');
    onNotify(`Added split "${trimmed}"`);
  };

  const confirmDeleteSplit = (idx: number) => {
    if (state.workouts.length <= 1) {
      onNotify('Keep at least one workout split.');
      return;
    }
    const prevWorkouts = state.workouts;
    const prevActive = state.activeSplitIndex;
    const removedName = state.workouts[idx]?.name ?? 'split';
    const next = state.workouts.filter((_, i) => i !== idx);
    const nextIdx = Math.max(0, Math.min(idx, next.length - 1));
    setSelectedSplitIdx(nextIdx);
    onUpdateWorkouts(next, nextIdx);
    onNotify(`Removed "${removedName}"`, () => {
      onUpdateWorkouts(prevWorkouts, prevActive);
      setSelectedSplitIdx(idx);
    });
  };

  const addExercise = () => {
    if (!split) return;
    const newId = makeId('ex');
    const newEx: Exercise = {
      id: newId,
      name: 'New Exercise',
      sets: 3,
      reps: 10,
      completedSets: 0,
      pr: 0,
      iconId: 'chest_1',
      mode: 'reps',
    };
    updateSplit(safeSplitIdx, (w) => ({
      ...w,
      exercises: [...w.exercises, newEx],
    }));
    setExpandedExId(newId);
    pendingFocusExIdRef.current = newId;
  };

  const duplicateExercise = (exIdx: number) => {
    if (!split) return;
    const source = split.exercises[exIdx];
    if (!source) return;
    const copyId = makeId('ex');
    const copy: Exercise = {
      ...source,
      id: copyId,
      name: `${source.name} (Copy)`,
      completedSets: 0,
    };
    const nextExercises = [...split.exercises];
    nextExercises.splice(exIdx + 1, 0, copy);
    updateSplit(safeSplitIdx, (w) => ({ ...w, exercises: nextExercises }));
    setExpandedExId(copyId);
    pendingFocusExIdRef.current = copyId;
    onNotify(`Duplicated "${source.name}"`);
  };

  const updateExercise = (exIdx: number, patch: Partial<Exercise>) => {
    updateSplit(safeSplitIdx, (w) => ({
      ...w,
      exercises: w.exercises.map((ex, i) => (i === exIdx ? { ...ex, ...patch } : ex)),
    }));
  };

  const moveExercise = (exIdx: number, targetIdx: number) => {
    if (!split) return;
    if (targetIdx < 0 || targetIdx >= split.exercises.length || targetIdx === exIdx) return;
    const copy = [...split.exercises];
    const [item] = copy.splice(exIdx, 1);
    copy.splice(targetIdx, 0, item);
    updateSplit(safeSplitIdx, (w) => ({ ...w, exercises: copy }));
  };

  const confirmDeleteExercise = (exIdx: number) => {
    if (!split) return;
    const prevWorkouts = state.workouts;
    const removed = split.exercises[exIdx];
    updateSplit(safeSplitIdx, (w) => ({
      ...w,
      exercises: w.exercises.filter((_, i) => i !== exIdx),
    }));
    if (removed) {
      if (expandedExId === removed.id) setExpandedExId(null);
      onNotify(`Deleted "${removed.name}"`, () => onUpdateWorkouts(prevWorkouts));
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workout-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Exported backup JSON');
  };

  const handleImportFile = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedState(text);
      setImportError('');
      setPendingImport(parsed);
    } catch (err) {
      setImportError(
        err instanceof Error && err.message.includes('v3')
          ? 'Expected a Workout Tracker v3 JSON backup.'
          : 'Could not parse JSON backup. Make sure it is a valid Workout Tracker export.'
      );
    } finally {
      input.value = '';
    }
  };

  const handleSplitTabKeyDown = (e: KeyboardEvent, idx: number) => {
    const count = state.workouts.length;
    if (count === 0) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % count;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + count) % count;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = count - 1;
    if (next >= 0) {
      e.preventDefault();
      setSelectedSplitIdx(next);
      const target = document.getElementById(`editor-split-tab-${state.workouts[next].id}`);
      target?.focus();
    }
  };

  const deleteSplitTarget = pendingDeleteSplitIdx !== null ? state.workouts[pendingDeleteSplitIdx] : null;
  const deleteExTarget =
    pendingDeleteExIdx !== null && split ? split.exercises[pendingDeleteExIdx] : null;
  const wakeLockSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  return (
    <div class="editor-view">
      <section class="panel" aria-labelledby="prefs-heading">
        <h2 id="prefs-heading" class="panel-title">Preferences</h2>
        <div class="pref-list">
          <div class="field-inline">
            <label for="theme-select">Appearance</label>
            <select
              id="theme-select"
              class="select-input"
              value={state.settings.theme}
              onChange={(e) =>
                onUpdateSettings({
                  ...state.settings,
                  theme: (e.target as HTMLSelectElement).value as ThemePreference,
                })
              }
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>

          <div class="field-inline">
            <label for="unit-select">Weight unit</label>
            <select
              id="unit-select"
              class="select-input"
              value={state.settings.unit}
              onChange={(e) =>
                onUpdateSettings({
                  ...state.settings,
                  unit: (e.target as HTMLSelectElement).value as WeightUnit,
                })
              }
            >
              <option value="kg">KG</option>
              <option value="lb">LB</option>
            </select>
          </div>

          <div class="field-inline">
            <label for="step-select">Weight increment</label>
            <select
              id="step-select"
              class="select-input"
              value={state.settings.weightStep}
              onChange={(e) =>
                onUpdateSettings({
                  ...state.settings,
                  weightStep: Number((e.target as HTMLSelectElement).value),
                })
              }
            >
              <option value={1.25}>1.25 {state.settings.unit.toUpperCase()}</option>
              <option value={2.5}>2.5 {state.settings.unit.toUpperCase()}</option>
              <option value={5}>5 {state.settings.unit.toUpperCase()}</option>
            </select>
          </div>

          <div class="field-inline">
            <label for="default-rest">Default rest timer</label>
            <select
              id="default-rest"
              class="select-input"
              value={state.settings.defaultRestSeconds}
              onChange={(e) =>
                onUpdateSettings({
                  ...state.settings,
                  defaultRestSeconds: Number((e.target as HTMLSelectElement).value),
                })
              }
            >
              <option value={60}>60s</option>
              <option value={90}>90s</option>
              <option value={120}>120s</option>
              <option value={180}>180s</option>
            </select>
          </div>

          <label class="toggle-row">
            <input
              type="checkbox"
              checked={state.settings.soundEnabled}
              onChange={(e) =>
                onUpdateSettings({
                  ...state.settings,
                  soundEnabled: (e.target as HTMLInputElement).checked,
                })
              }
            />
            <span>Play chime on set &amp; timer completion</span>
          </label>

          <label class="toggle-row">
            <input
              type="checkbox"
              checked={state.settings.autoStartTimer}
              onChange={(e) =>
                onUpdateSettings({
                  ...state.settings,
                  autoStartTimer: (e.target as HTMLInputElement).checked,
                })
              }
            />
            <span>Auto-start rest timer when completing a set</span>
          </label>

          <label class="toggle-row">
            <input
              type="checkbox"
              checked={state.settings.collapseCompleted}
              onChange={(e) =>
                onUpdateSettings({
                  ...state.settings,
                  collapseCompleted: (e.target as HTMLInputElement).checked,
                })
              }
            />
            <span>Auto-collapse completed exercises</span>
          </label>

          {wakeLockSupported && (
            <label class="toggle-row">
              <input
                type="checkbox"
                checked={state.settings.keepAwake}
                onChange={(e) =>
                  onUpdateSettings({
                    ...state.settings,
                    keepAwake: (e.target as HTMLInputElement).checked,
                  })
                }
              />
              <span>Keep screen awake during workouts</span>
            </label>
          )}
        </div>
      </section>

      <section class="panel" aria-labelledby="splits-heading">
        <div class="panel-header-row">
          <h2 id="splits-heading" class="panel-title">Workout Splits</h2>
          {state.workouts.length >= MAX_WORKOUT_SPLITS - 5 && (
            <span class="limit-hint">
              {state.workouts.length}/{MAX_WORKOUT_SPLITS} splits
            </span>
          )}
        </div>

        <div class="split-tabs" role="tablist" aria-label="Edit split">
          {state.workouts.map((w, idx) => (
            <button
              key={w.id}
              id={`editor-split-tab-${w.id}`}
              type="button"
              role="tab"
              aria-selected={idx === safeSplitIdx}
              tabIndex={idx === safeSplitIdx ? 0 : -1}
              class={`chip ${idx === safeSplitIdx ? 'chip-active' : ''}`}
              onClick={() => {
                setSelectedSplitIdx(idx);
                setExpandedExId(null);
              }}
              onKeyDown={(e) => handleSplitTabKeyDown(e, idx)}
            >
              {w.name}
            </button>
          ))}
        </div>

        <form class="add-split-form" onSubmit={addSplit}>
          <label for="new-split-name" class="visually-hidden">New split name</label>
          <input
            id="new-split-name"
            type="text"
            maxLength={80}
            class="text-input"
            placeholder="New split name (e.g. Push)"
            value={newSplitName}
            onInput={(e) => {
              setNewSplitName((e.target as HTMLInputElement).value);
              if (splitNameError) setSplitNameError('');
            }}
          />
          <button type="submit" class="btn btn-primary" disabled={!newSplitName.trim()}>
            Add Split
          </button>
        </form>
        {splitNameError && (
          <p class="error-text" role="alert">{splitNameError}</p>
        )}

        {split && (
          <div class="split-editor-box">
            <div class="split-name-row">
              <div class="field-group">
                <label for="split-rename">Split Name</label>
                <input
                  id="split-rename"
                  type="text"
                  maxLength={80}
                  class="text-input"
                  value={split.name}
                  onInput={(e) =>
                    updateSplit(safeSplitIdx, (w) => ({
                      ...w,
                      name: (e.target as HTMLInputElement).value,
                    }))
                  }
                  onBlur={(e) => {
                    const trimmed = (e.target as HTMLInputElement).value.trim();
                    if (!trimmed) {
                      updateSplit(safeSplitIdx, (w) => ({ ...w, name: 'Workout' }));
                      onNotify('Split name cannot be empty — reverted to "Workout".');
                    } else if (trimmed !== split.name) {
                      updateSplit(safeSplitIdx, (w) => ({ ...w, name: trimmed }));
                    }
                  }}
                />
              </div>
              <button
                type="button"
                class="btn btn-danger-soft"
                onClick={() => setPendingDeleteSplitIdx(safeSplitIdx)}
                disabled={state.workouts.length <= 1}
              >
                Delete Split
              </button>
            </div>

            <div class="editor-exercises-header">
              <h3>Exercises ({split.exercises.length})</h3>
              <button type="button" class="btn btn-sm btn-primary" onClick={addExercise}>
                + Add Exercise
              </button>
            </div>

            <div class="editor-exercise-list">
              {split.exercises.map((ex, exIdx) => {
                const isExpanded = expandedExId === ex.id;
                const mode: ExerciseMode = ex.mode === 'time' ? 'time' : 'reps';
                return (
                  <div key={ex.id} class={`editor-exercise-item ${isExpanded ? 'editor-exercise-expanded' : ''}`}>
                    <div class="editor-ex-summary">
                      <button
                        type="button"
                        class="editor-ex-toggle"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedExId(isExpanded ? null : ex.id)}
                      >
                        <img
                          src={`./icons/${ex.iconId}.png`}
                          alt=""
                          class="exercise-icon editor-thumb"
                          width="28"
                          height="28"
                        />
                        <span class="editor-ex-title-group">
                          <strong>{ex.name}</strong>
                          <span class="editor-ex-sub">
                            {mode === 'time'
                              ? `${ex.sets} × ${ex.reps} min`
                              : `${ex.sets} × ${ex.reps} reps`}
                            {ex.restSeconds ? ` · ${ex.restSeconds}s rest` : ''}
                          </span>
                        </span>
                        <span class="editor-chevron" aria-hidden="true">
                          {isExpanded ? '▾' : '▸'}
                        </span>
                      </button>

                      <div class="reorder-btns">
                        <button
                          type="button"
                          class="btn btn-sm btn-secondary"
                          onClick={() => moveExercise(exIdx, exIdx - 1)}
                          disabled={exIdx === 0}
                          aria-label={`Move ${ex.name} up`}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm btn-secondary"
                          onClick={() => moveExercise(exIdx, exIdx + 1)}
                          disabled={exIdx === split.exercises.length - 1}
                          aria-label={`Move ${ex.name} down`}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm btn-danger-soft"
                          onClick={() => setPendingDeleteExIdx(exIdx)}
                          aria-label={`Delete ${ex.name}`}
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div class="editor-ex-body">
                        <div class="field-group">
                          <label for={`ex-name-${ex.id}`}>Name</label>
                          <input
                            id={`ex-name-${ex.id}`}
                            type="text"
                            maxLength={120}
                            class="text-input"
                            value={ex.name}
                            onInput={(e) =>
                              updateExercise(exIdx, { name: (e.target as HTMLInputElement).value })
                            }
                            onBlur={(e) => {
                              const trimmed = (e.target as HTMLInputElement).value.trim();
                              if (!trimmed) {
                                updateExercise(exIdx, { name: 'Exercise' });
                              } else if (trimmed !== ex.name) {
                                updateExercise(exIdx, { name: trimmed });
                              }
                            }}
                          />
                        </div>

                        <div class="editor-ex-grid">
                          <div class="field-group">
                            <label for={`ex-mode-${ex.id}`}>Type</label>
                            <select
                              id={`ex-mode-${ex.id}`}
                              class="select-input"
                              value={mode}
                              onChange={(e) =>
                                updateExercise(exIdx, {
                                  mode: (e.target as HTMLSelectElement).value as ExerciseMode,
                                })
                              }
                            >
                              <option value="reps">Reps</option>
                              <option value="time">Time (min)</option>
                            </select>
                          </div>
                          <div class="field-group">
                            <label for={`ex-sets-${ex.id}`}>{mode === 'time' ? 'Rounds' : 'Sets'}</label>
                            <input
                              id={`ex-sets-${ex.id}`}
                              type="number"
                              min="1"
                              max="50"
                              class="text-input"
                              value={ex.sets}
                              onChange={(e) => {
                                const v = Math.max(1, Math.min(50, parseInt((e.target as HTMLInputElement).value, 10) || 1));
                                updateExercise(exIdx, { sets: v });
                              }}
                            />
                          </div>
                          <div class="field-group">
                            <label for={`ex-reps-${ex.id}`}>{mode === 'time' ? 'Minutes' : 'Reps'}</label>
                            <input
                              id={`ex-reps-${ex.id}`}
                              type="number"
                              min="1"
                              max="500"
                              class="text-input"
                              value={ex.reps}
                              onChange={(e) => {
                                const v = Math.max(1, Math.min(500, parseInt((e.target as HTMLInputElement).value, 10) || 1));
                                updateExercise(exIdx, { reps: v });
                              }}
                            />
                          </div>
                        </div>

                        <div class="editor-ex-grid-2">
                          <div class="field-group">
                            <label for={`ex-rest-${ex.id}`}>Custom rest (s)</label>
                            <input
                              id={`ex-rest-${ex.id}`}
                              type="number"
                              min="15"
                              max="600"
                              step="15"
                              class="text-input"
                              placeholder={`Default (${state.settings.defaultRestSeconds}s)`}
                              value={ex.restSeconds ?? ''}
                              onChange={(e) => {
                                const v = (e.target as HTMLInputElement).value.trim();
                                updateExercise(exIdx, {
                                  restSeconds: v ? Math.min(600, Math.max(15, parseInt(v, 10) || 90)) : undefined,
                                });
                              }}
                            />
                          </div>
                          <div class="field-group">
                            <label for={`ex-notes-${ex.id}`}>Note / Cue</label>
                            <input
                              id={`ex-notes-${ex.id}`}
                              type="text"
                              maxLength={240}
                              class="text-input"
                              placeholder="Seat, pin, grip..."
                              value={ex.notes ?? ''}
                              onChange={(e) => {
                                const v = (e.target as HTMLInputElement).value.trim();
                                updateExercise(exIdx, { notes: v || undefined });
                              }}
                            />
                          </div>
                        </div>

                        <div class="field-group">
                          <span class="field-label-text">Primary Icon</span>
                          <div class="icon-picker-grid" role="group" aria-label={`Primary icon for ${ex.name}`}>
                            {AVAILABLE_ICONS.map((ic) => (
                              <button
                                key={ic.id}
                                type="button"
                                class={`icon-option ${ex.iconId === ic.id ? 'icon-option-active' : ''}`}
                                aria-pressed={ex.iconId === ic.id}
                                aria-label={ic.label}
                                onClick={() => updateExercise(exIdx, { iconId: ic.id })}
                              >
                                <img src={`./icons/${ic.id}.png`} alt="" width="28" height="28" />
                              </button>
                            ))}
                          </div>
                        </div>

                        <div class="field-group">
                          <span class="field-label-text">Secondary Icon (optional)</span>
                          <div class="icon-picker-grid" role="group" aria-label={`Secondary icon for ${ex.name}`}>
                            <button
                              type="button"
                              class={`icon-option icon-option-none ${!ex.iconAlt ? 'icon-option-active' : ''}`}
                              aria-pressed={!ex.iconAlt}
                              onClick={() => updateExercise(exIdx, { iconAlt: undefined })}
                            >
                              None
                            </button>
                            {AVAILABLE_ICONS.map((ic) => (
                              <button
                                key={ic.id}
                                type="button"
                                class={`icon-option ${ex.iconAlt === ic.id ? 'icon-option-active' : ''}`}
                                aria-pressed={ex.iconAlt === ic.id}
                                aria-label={`Secondary: ${ic.label}`}
                                onClick={() => updateExercise(exIdx, { iconAlt: ic.id })}
                              >
                                <img src={`./icons/${ic.id}.png`} alt="" width="28" height="28" />
                              </button>
                            ))}
                          </div>
                        </div>

                        <div class="editor-ex-actions">
                          <button
                            type="button"
                            class="btn btn-sm btn-secondary"
                            disabled={exIdx === 0}
                            onClick={() => moveExercise(exIdx, 0)}
                          >
                            Move to Top
                          </button>
                          <button
                            type="button"
                            class="btn btn-sm btn-secondary"
                            disabled={exIdx === split.exercises.length - 1}
                            onClick={() => moveExercise(exIdx, split.exercises.length - 1)}
                          >
                            Move to Bottom
                          </button>
                          <button
                            type="button"
                            class="btn btn-sm btn-secondary"
                            onClick={() => duplicateExercise(exIdx)}
                          >
                            Duplicate
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section class="panel" aria-labelledby="backup-heading">
        <h2 id="backup-heading" class="panel-title">Backup &amp; Reset</h2>
        <div class="backup-actions">
          <button type="button" class="btn btn-secondary" onClick={exportJson}>
            Export JSON
          </button>

          <label class="btn btn-secondary file-btn">
            Import JSON
            <input type="file" accept="application/json" class="visually-hidden" onChange={handleImportFile} />
          </label>

          <button type="button" class="btn btn-danger-soft" onClick={() => setConfirmResetOpen(true)}>
            Reset Splits (Keep PRs)
          </button>
        </div>
        {importError && (
          <p class="error-text" role="alert">
            {importError}
          </p>
        )}
      </section>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset workout splits?"
        message="This restores the default TRICEST, BIBACK, and Shoug workouts and clears completed sets. Your Personal Records (PRs), Level, and History will be kept."
        confirmLabel="Reset Splits"
        destructive
        onConfirm={() => {
          setConfirmResetOpen(false);
          onResetDefaults();
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />

      <ConfirmDialog
        open={pendingDeleteSplitIdx !== null}
        title={`Delete "${deleteSplitTarget?.name ?? 'split'}"?`}
        message={`This removes ${deleteSplitTarget?.exercises.length ?? 0} exercises from this split. You can undo right after deleting.`}
        confirmLabel="Delete Split"
        destructive
        onConfirm={() => {
          const idx = pendingDeleteSplitIdx;
          setPendingDeleteSplitIdx(null);
          if (idx !== null) confirmDeleteSplit(idx);
        }}
        onCancel={() => setPendingDeleteSplitIdx(null)}
      />

      <ConfirmDialog
        open={pendingDeleteExIdx !== null}
        title={`Delete "${deleteExTarget?.name ?? 'exercise'}"?`}
        message="You can restore it using the Undo button immediately after deleting."
        confirmLabel="Delete Exercise"
        destructive
        onConfirm={() => {
          const idx = pendingDeleteExIdx;
          setPendingDeleteExIdx(null);
          if (idx !== null) confirmDeleteExercise(idx);
        }}
        onCancel={() => setPendingDeleteExIdx(null)}
      />

      <ConfirmDialog
        open={pendingImport !== null}
        title="Replace data with backup?"
        message={
          pendingImport
            ? `Current: ${state.workouts.length} splits, ${state.history.length} sessions, ${state.prLog.length} PRs.\nBackup: ${pendingImport.workouts.length} splits, ${pendingImport.history.length} sessions, ${pendingImport.prLog.length} PRs.`
            : ''
        }
        confirmLabel="Import Backup"
        destructive
        onConfirm={() => {
          const next = pendingImport;
          setPendingImport(null);
          if (next) {
            onImportState(next);
            onNotify('Imported workout data');
          }
        }}
        onCancel={() => setPendingImport(null)}
      />
    </div>
  );
}
