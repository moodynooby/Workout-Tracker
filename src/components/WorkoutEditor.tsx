import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  cacheExerciseOffline,
  findBest3dMatch,
  loadCatalog3d,
  type CatalogExercise,
} from '../data/catalog3d';
import type { Sex } from '../player';
import { parseImportedState } from '../storage';
import type { AppSettings, Exercise, WorkoutAppState, WorkoutSplit } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface WorkoutEditorProps {
  state: WorkoutAppState;
  onUpdateWorkouts: (workouts: WorkoutSplit[], nextActiveIndex?: number) => void;
  onUpdateSettings: (settings: AppSettings) => void;
  onImportState: (next: WorkoutAppState) => void;
  onResetDefaults: () => void;
  onNotify: (msg: string) => void;
  onPreview3d: (exercise: CatalogExercise) => void;
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

export function WorkoutEditor({
  state,
  onUpdateWorkouts,
  onUpdateSettings,
  onImportState,
  onResetDefaults,
  onNotify,
  onPreview3d,
}: WorkoutEditorProps) {
  const [selectedSplitIdx, setSelectedSplitIdx] = useState(
    Math.min(state.activeSplitIndex, Math.max(0, state.workouts.length - 1))
  );
  const [newSplitName, setNewSplitName] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [importError, setImportError] = useState('');
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [showDbPicker, setShowDbPicker] = useState(false);
  const [dbQuery, setDbQuery] = useState('');

  useEffect(() => {
    void loadCatalog3d().then(setCatalog).catch(() => {});
  }, []);

  const dbMatches = useMemo(() => {
    const q = dbQuery.trim().toLowerCase();
    const list = q
      ? catalog.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.muscles.some((m) => m.name.toLowerCase().includes(q))
        )
      : catalog;
    return list.slice(0, 25);
  }, [catalog, dbQuery]);

  const split = state.workouts[selectedSplitIdx] ?? state.workouts[0];

  const updateSplit = (idx: number, updater: (w: WorkoutSplit) => WorkoutSplit) => {
    const next = state.workouts.map((w, i) => (i === idx ? updater(w) : w));
    onUpdateWorkouts(next);
  };

  const addSplit = (e: Event) => {
    e.preventDefault();
    const trimmed = newSplitName.trim();
    if (!trimmed) return;
    const next: WorkoutSplit[] = [
      ...state.workouts,
      { id: makeId('split'), name: trimmed, exercises: [] },
    ];
    onUpdateWorkouts(next);
    setSelectedSplitIdx(next.length - 1);
    setNewSplitName('');
    onNotify(`Added split "${trimmed}"`);
  };

  const deleteSplit = (idx: number) => {
    if (state.workouts.length <= 1) {
      onNotify('Keep at least one workout split.');
      return;
    }
    const removedName = state.workouts[idx]?.name ?? 'split';
    const next = state.workouts.filter((_, i) => i !== idx);
    const nextIdx = Math.max(0, Math.min(idx, next.length - 1));
    setSelectedSplitIdx(nextIdx);
    onUpdateWorkouts(next, nextIdx);
    onNotify(`Removed "${removedName}"`);
  };

  const addExercise = () => {
    if (!split) return;
    const newEx: Exercise = {
      id: makeId('ex'),
      name: 'New Exercise',
      sets: 3,
      reps: 10,
      completedSets: 0,
      pr: 0,
      iconId: 'chest_1',
    };
    updateSplit(selectedSplitIdx, (w) => ({
      ...w,
      exercises: [...w.exercises, newEx],
    }));
  };

  const addExerciseFrom3dDb = (item: CatalogExercise) => {
    if (!split) return;
    const newEx: Exercise = {
      id: makeId('ex'),
      name: item.name,
      sets: 3,
      reps: 10,
      completedSets: 0,
      pr: 0,
      exercise3dId: item.id,
    };
    updateSplit(selectedSplitIdx, (w) => ({
      ...w,
      exercises: [...w.exercises, newEx],
    }));
    const sex: Sex = state.settings.preferredSex ?? 'male';
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void cacheExerciseOffline(item.id, sex).catch(() => {});
    }
    onNotify(`Added "${item.name}" with 3D animation`);
  };

  const updateExercise = (exIdx: number, patch: Partial<Exercise>) => {
    updateSplit(selectedSplitIdx, (w) => ({
      ...w,
      exercises: w.exercises.map((ex, i) => (i === exIdx ? { ...ex, ...patch } : ex)),
    }));
  };

  const moveExercise = (exIdx: number, dir: -1 | 1) => {
    if (!split) return;
    const target = exIdx + dir;
    if (target < 0 || target >= split.exercises.length) return;
    const copy = [...split.exercises];
    const [item] = copy.splice(exIdx, 1);
    copy.splice(target, 0, item);
    updateSplit(selectedSplitIdx, (w) => ({ ...w, exercises: copy }));
  };

  const deleteExercise = (exIdx: number) => {
    updateSplit(selectedSplitIdx, (w) => ({
      ...w,
      exercises: w.exercises.filter((_, i) => i !== exIdx),
    }));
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
      onImportState(parsed);
      setImportError('');
      onNotify('Imported workout data');
    } catch {
      setImportError('Could not parse JSON backup. Make sure it is a valid Workout Tracker export.');
    } finally {
      input.value = '';
    }
  };

  return (
    <div class="editor-view">
      <section class="panel" aria-labelledby="prefs-heading">
        <h2 id="prefs-heading" class="panel-title">Preferences</h2>
        <div class="pref-list">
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

          <div class="field-inline">
            <label for="default-rest">Default rest (seconds)</label>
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

          <div class="field-inline">
            <label for="default-sex">3D body model</label>
            <select
              id="default-sex"
              class="select-input"
              value={state.settings.preferredSex ?? 'male'}
              onChange={(e) =>
                onUpdateSettings({
                  ...state.settings,
                  preferredSex: (e.target as HTMLSelectElement).value as Sex,
                })
              }
            >
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </div>
        </div>
      </section>

      <section class="panel" aria-labelledby="splits-heading">
        <h2 id="splits-heading" class="panel-title">Workout Splits</h2>

        <div class="split-tabs" role="tablist" aria-label="Edit split">
          {state.workouts.map((w, idx) => (
            <button
              key={w.id}
              type="button"
              role="tab"
              aria-selected={idx === selectedSplitIdx}
              class={`chip ${idx === selectedSplitIdx ? 'chip-active' : ''}`}
              onClick={() => setSelectedSplitIdx(idx)}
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
            class="text-input"
            placeholder="New split name (e.g. Push)"
            value={newSplitName}
            onInput={(e) => setNewSplitName((e.target as HTMLInputElement).value)}
          />
          <button type="submit" class="btn btn-primary">Add Split</button>
        </form>

        {split && (
          <div class="split-editor-box">
            <div class="split-name-row">
              <div class="field-group">
                <label for="split-rename">Split Name</label>
                <input
                  id="split-rename"
                  type="text"
                  class="text-input"
                  value={split.name}
                  onInput={(e) =>
                    updateSplit(selectedSplitIdx, (w) => ({
                      ...w,
                      name: (e.target as HTMLInputElement).value,
                    }))
                  }
                />
              </div>
              <button
                type="button"
                class="btn btn-danger-soft"
                onClick={() => deleteSplit(selectedSplitIdx)}
                disabled={state.workouts.length <= 1}
              >
                Delete Split
              </button>
            </div>

            <div class="editor-exercises-header">
              <h3>Exercises ({split.exercises.length})</h3>
              <div class="editor-add-actions">
                <button
                  type="button"
                  class={`btn btn-sm ${showDbPicker ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setShowDbPicker((v) => !v)}
                >
                  {showDbPicker ? 'Hide 3D DB' : '+ Add from 3D DB'}
                </button>
                <button type="button" class="btn btn-sm btn-primary" onClick={addExercise}>
                  + Custom
                </button>
              </div>
            </div>

            {showDbPicker && (
              <div class="db-picker-box">
                <input
                  type="search"
                  class="text-input"
                  placeholder="Search 680 3D exercises (e.g. Bench Press, Squat, Curl)..."
                  aria-label="Search 3D animation database"
                  value={dbQuery}
                  onInput={(e) => setDbQuery((e.target as HTMLInputElement).value)}
                />
                <div class="db-picker-list">
                  {dbMatches.map((item) => (
                    <div key={item.id} class="db-picker-row">
                      <div class="db-picker-info">
                        <strong>{item.name}</strong>
                        <span>{item.muscles.slice(0, 2).map((m) => m.name).join(', ')}</span>
                      </div>
                      <div class="db-picker-btns">
                        <button
                          type="button"
                          class="btn btn-sm btn-ghost"
                          onClick={() => onPreview3d(item)}
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm btn-primary"
                          onClick={() => addExerciseFrom3dDb(item)}
                        >
                          + Add
                        </button>
                      </div>
                    </div>
                  ))}
                  {dbMatches.length === 0 && (
                    <p class="db-picker-empty">No 3D exercises match "{dbQuery}".</p>
                  )}
                </div>
              </div>
            )}

            <div class="editor-exercise-list">
              {split.exercises.map((ex, exIdx) => {
                const matched3d =
                  (ex.exercise3dId ? catalog.find((c) => c.id === ex.exercise3dId) : null) ??
                  findBest3dMatch(ex.name, catalog);
                return (
                  <div key={ex.id} class="editor-exercise-item">
                    <div class="editor-ex-top">
                      <div class="field-group flex-1">
                        <label for={`ex-name-${ex.id}`}>Name</label>
                        <input
                          id={`ex-name-${ex.id}`}
                          type="text"
                          class="text-input"
                          value={ex.name}
                          onInput={(e) =>
                            updateExercise(exIdx, { name: (e.target as HTMLInputElement).value })
                          }
                        />
                      </div>
                      <div class="reorder-btns">
                        <button
                          type="button"
                          class="btn btn-sm btn-secondary"
                          onClick={() => moveExercise(exIdx, -1)}
                          disabled={exIdx === 0}
                          aria-label={`Move ${ex.name} up`}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm btn-secondary"
                          onClick={() => moveExercise(exIdx, 1)}
                          disabled={exIdx === split.exercises.length - 1}
                          aria-label={`Move ${ex.name} down`}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm btn-danger-soft"
                          onClick={() => deleteExercise(exIdx)}
                          aria-label={`Delete ${ex.name}`}
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    <div class="editor-ex-grid">
                      <div class="field-group">
                        <label for={`ex-sets-${ex.id}`}>Sets</label>
                        <input
                          id={`ex-sets-${ex.id}`}
                          type="text"
                          inputMode="numeric"
                          class="text-input"
                          value={ex.sets}
                          onChange={(e) => {
                            const v = Math.max(1, parseInt((e.target as HTMLInputElement).value, 10) || 1);
                            updateExercise(exIdx, { sets: v });
                          }}
                        />
                      </div>
                      <div class="field-group">
                        <label for={`ex-reps-${ex.id}`}>Reps</label>
                        <input
                          id={`ex-reps-${ex.id}`}
                          type="text"
                          inputMode="numeric"
                          class="text-input"
                          value={ex.reps}
                          onChange={(e) => {
                            const v = Math.max(1, parseInt((e.target as HTMLInputElement).value, 10) || 1);
                            updateExercise(exIdx, { reps: v });
                          }}
                        />
                      </div>
                    </div>

                    {catalog.length > 0 && (
                      <div class="editor-3d-link-row">
                        <div class="field-group flex-1">
                          <label for={`ex-3d-${ex.id}`}>
                            3D Animation {!ex.exercise3dId && matched3d ? '(Auto-matched)' : ''}
                          </label>
                          <select
                            id={`ex-3d-${ex.id}`}
                            class="select-input"
                            value={ex.exercise3dId ?? ''}
                            onChange={(e) => {
                              const nextId = (e.target as HTMLSelectElement).value || undefined;
                              updateExercise(exIdx, { exercise3dId: nextId });
                              if (nextId && (typeof navigator === 'undefined' || navigator.onLine)) {
                                void cacheExerciseOffline(nextId, state.settings.preferredSex ?? 'male').catch(() => {});
                              }
                            }}
                          >
                            <option value="">
                              {matched3d ? `Auto: ${matched3d.name}` : 'Auto-match by name'}
                            </option>
                            {catalog.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        {matched3d && (
                          <button
                            type="button"
                            class="btn btn-sm btn-3d"
                            onClick={() => onPreview3d(matched3d)}
                          >
                            3D View
                          </button>
                        )}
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
    </div>
  );
}
