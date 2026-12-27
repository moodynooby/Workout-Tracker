import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  cacheExerciseOffline,
  findBest3dMatch,
  loadCatalog3d,
  type CatalogExercise,
} from '../data/catalog3d';
import { MAX_WORKOUT_SPLITS, STARTER_TEMPLATES } from '../data/defaults';
import type { Sex } from '../player';
import { makeId, parseImportedState } from '../storage';
import { formatWeightValue } from '../utils/units';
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

type TemplateKey = keyof typeof STARTER_TEMPLATES;

const REST_PRESETS = [60, 90, 120, 180] as const;
const FORMULA_INJECTION_RE = /^[=+\-@\t\r]/;

function clampRestSeconds(value: number): number {
  return Math.max(15, Math.min(600, Math.round(value)));
}

function csvCell(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  let str = String(value);
  if (typeof value === 'string' && FORMULA_INJECTION_RE.test(str)) {
    str = `'${str}`;
  } else if (typeof value === 'number' && !Number.isFinite(value)) {
    return '';
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | undefined | null>>
): string {
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ];
  return `${lines.join('\r\n')}\r\n`;
}

function downloadBlob(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface WorkoutEditorProps {
  state: WorkoutAppState;
  onUpdateWorkouts: (workouts: WorkoutSplit[], nextActiveIndex?: number) => void;
  onUpdateSettings: (settings: AppSettings) => void;
  onImportState: (next: WorkoutAppState) => void;
  onResetDefaults: () => void;
  onNotify: (msg: string, undo?: () => void) => void;
  onApplyTemplate?: (templateKey: keyof typeof STARTER_TEMPLATES, preservePrs: boolean) => void;
  onJumpToSplit?: (splitIdx: number) => void;
  preferredSex?: Sex;
  onPreview3d?: (exercise: CatalogExercise) => void;
}

export function WorkoutEditor({
  state,
  onUpdateWorkouts,
  onUpdateSettings,
  onImportState,
  onResetDefaults,
  onNotify,
  onApplyTemplate,
  onJumpToSplit,
  preferredSex = 'male',
  onPreview3d,
}: WorkoutEditorProps) {
  const [selectedSplitIdx, setSelectedSplitIdx] = useState(
    Math.min(state.activeSplitIndex, Math.max(0, state.workouts.length - 1))
  );
  const [expandedExId, setExpandedExId] = useState<string | null>(null);
  const [moveTargetSplitId, setMoveTargetSplitId] = useState('');
  const [newSplitName, setNewSplitName] = useState('');
  const [splitNameError, setSplitNameError] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [pendingTemplateKey, setPendingTemplateKey] = useState<TemplateKey | null>(null);
  const [pendingDeleteSplitIdx, setPendingDeleteSplitIdx] = useState<number | null>(null);
  const [pendingDeleteExIdx, setPendingDeleteExIdx] = useState<number | null>(null);
  const [pendingImport, setPendingImport] = useState<WorkoutAppState | null>(null);
  const [importError, setImportError] = useState('');
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [showDbPicker, setShowDbPicker] = useState(false);
  const [dbQuery, setDbQuery] = useState('');
  const pendingFocusExIdRef = useRef<string | null>(null);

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

  // Always clamp index so edits never target an out-of-bounds split after reset/import
  const safeSplitIdx = Math.min(selectedSplitIdx, Math.max(0, state.workouts.length - 1));
  const split = state.workouts[safeSplitIdx];

  useEffect(() => {
    if (safeSplitIdx !== selectedSplitIdx) {
      setSelectedSplitIdx(safeSplitIdx);
    }
  }, [safeSplitIdx, selectedSplitIdx]);

  useEffect(() => {
    setMoveTargetSplitId('');
  }, [expandedExId, safeSplitIdx]);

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

  const moveSplit = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= state.workouts.length || fromIdx === toIdx) return;
    const activeSplitId = state.workouts[state.activeSplitIndex]?.id;
    const next = [...state.workouts];
    const movingSplit = next[fromIdx];
    next[fromIdx] = next[toIdx];
    next[toIdx] = movingSplit;
    const nextActiveIndex = activeSplitId
      ? next.findIndex((w) => w.id === activeSplitId)
      : -1;
    setSelectedSplitIdx(toIdx);
    onUpdateWorkouts(next, nextActiveIndex >= 0 ? nextActiveIndex : state.activeSplitIndex);
    window.requestAnimationFrame(() => {
      const tab = document.getElementById(`editor-split-tab-${movingSplit.id}`);
      tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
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

  const duplicateSplit = (idx: number) => {
    const source = state.workouts[idx];
    if (!source) return;
    if (state.workouts.length >= MAX_WORKOUT_SPLITS) {
      onNotify(`Maximum of ${MAX_WORKOUT_SPLITS} splits reached.`);
      return;
    }
    const prevWorkouts = state.workouts;
    const prevActiveIndex = state.activeSplitIndex;
    const activeSplitId = prevWorkouts[prevActiveIndex]?.id;
    const copySuffix = ' (Copy)';
    const maxBaseLength = 80 - copySuffix.length;
    const copyName = `${source.name.slice(0, maxBaseLength).trimEnd()}${copySuffix}`;
    const copy: WorkoutSplit = {
      id: makeId('split'),
      name: copyName,
      exercises: source.exercises.map((ex) => ({
        ...ex,
        id: makeId('ex'),
        completedSets: 0,
      })),
    };
    const next = [...prevWorkouts];
    const insertIdx = idx + 1;
    next.splice(insertIdx, 0, copy);
    const nextActiveIndex = activeSplitId
      ? next.findIndex((w) => w.id === activeSplitId)
      : prevActiveIndex;
    setSelectedSplitIdx(insertIdx);
    setExpandedExId(null);
    onUpdateWorkouts(next, nextActiveIndex >= 0 ? nextActiveIndex : prevActiveIndex);
    onNotify(`Duplicated "${source.name}"`, () => {
      onUpdateWorkouts(prevWorkouts, prevActiveIndex);
      setSelectedSplitIdx(Math.min(idx, Math.max(0, prevWorkouts.length - 1)));
    });
    window.requestAnimationFrame(() => {
      const tab = document.getElementById(`editor-split-tab-${copy.id}`);
      tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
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

  const addExerciseFrom3dDb = (item: CatalogExercise) => {
    if (!split) return;
    const newId = makeId('ex');
    const newEx: Exercise = {
      id: newId,
      name: item.name,
      sets: 3,
      reps: 10,
      completedSets: 0,
      pr: 0,
      exercise3dId: item.id,
      mode: 'reps',
    };
    updateSplit(safeSplitIdx, (w) => ({
      ...w,
      exercises: [...w.exercises, newEx],
    }));
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void cacheExerciseOffline(item.id, preferredSex).catch(() => {});
    }
    onNotify(`Added "${item.name}" with 3D animation`);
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

  const moveExerciseToSplit = (exIdx: number, targetSplitIdx: number) => {
    if (!split) return;
    const ex = split.exercises[exIdx];
    const targetSplit = state.workouts[targetSplitIdx];
    if (!ex || !targetSplit || targetSplitIdx === safeSplitIdx) return;
    const prevWorkouts = state.workouts;
    const next = state.workouts.map((w, i) => {
      if (i === safeSplitIdx) {
        return { ...w, exercises: w.exercises.filter((_, j) => j !== exIdx) };
      }
      if (i === targetSplitIdx) {
        return { ...w, exercises: [...w.exercises, { ...ex, completedSets: 0 }] };
      }
      return w;
    });
    onUpdateWorkouts(next);
    setExpandedExId(null);
    setMoveTargetSplitId('');
    onNotify(`Moved "${ex.name}" to "${targetSplit.name}"`, () => {
      onUpdateWorkouts(prevWorkouts);
    });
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
    downloadBlob(
      JSON.stringify(state, null, 2),
      'application/json',
      `workout-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`
    );
    onNotify('Exported backup JSON');
  };

  const exportSessionsCsv = () => {
    if (state.history.length === 0) return;
    const csv = buildCsv(
      ['date', 'split', 'sets_completed', 'sets_target', 'duration_seconds', 'prs_hit', 'exp_earned'],
      state.history.map((entry) => [
        entry.completedAt,
        entry.splitName,
        entry.totalSetsCompleted,
        entry.totalSetsTarget,
        entry.durationSeconds ?? '',
        entry.prsHit ?? '',
        entry.expEarned,
      ])
    );
    downloadBlob(
      csv,
      'text/csv;charset=utf-8',
      `workout-tracker-sessions-${new Date().toISOString().slice(0, 10)}.csv`
    );
    onNotify('Exported sessions CSV');
  };

  const exportPrsCsv = () => {
    if (state.prLog.length === 0) return;
    const unit = state.settings.unit;
    const csv = buildCsv(
      ['date', 'exercise', 'weight', 'previous', 'unit'],
      state.prLog.map((pr) => [
        pr.recordedAt,
        pr.exerciseName,
        formatWeightValue(pr.weightKg, unit),
        formatWeightValue(pr.previousKg, unit),
        unit,
      ])
    );
    downloadBlob(
      csv,
      'text/csv;charset=utf-8',
      `workout-tracker-prs-${new Date().toISOString().slice(0, 10)}.csv`
    );
    onNotify('Exported PRs CSV');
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
      setExpandedExId(null);
      const target = document.getElementById(`editor-split-tab-${state.workouts[next].id}`);
      target?.focus();
      target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const deleteSplitTarget = pendingDeleteSplitIdx !== null ? state.workouts[pendingDeleteSplitIdx] : null;
  const deleteExTarget =
    pendingDeleteExIdx !== null && split ? split.exercises[pendingDeleteExIdx] : null;
  const pendingTemplate = pendingTemplateKey ? STARTER_TEMPLATES[pendingTemplateKey] : null;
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

          <div class="field-group">
            <label for="default-rest">Default rest timer (seconds)</label>
            <div class="timer-presets" role="group" aria-label="Default rest presets">
              {REST_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  class={`chip ${state.settings.defaultRestSeconds === sec ? 'chip-active' : ''}`}
                  aria-pressed={state.settings.defaultRestSeconds === sec}
                  onClick={() =>
                    onUpdateSettings({
                      ...state.settings,
                      defaultRestSeconds: sec,
                    })
                  }
                >
                  {sec}s
                </button>
              ))}
              <input
                id="default-rest"
                type="number"
                min="15"
                max="600"
                step="5"
                class="text-input rest-input-narrow"
                value={state.settings.defaultRestSeconds}
                onChange={(e) => {
                  const input = e.target as HTMLInputElement;
                  const raw = parseInt(input.value, 10);
                  const nextRest = Number.isNaN(raw) ? 90 : clampRestSeconds(raw);
                  input.value = String(nextRest);
                  onUpdateSettings({
                    ...state.settings,
                    defaultRestSeconds: nextRest,
                  });
                }}
              />
            </div>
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

        <div class="split-tabs scroller-fade" role="tablist" aria-label="Edit split">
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
          <div
            class="split-editor-box"
            role="tabpanel"
            aria-labelledby={`editor-split-tab-${split.id}`}
          >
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

            <div class="editor-ex-actions split-actions-row">
              <button
                type="button"
                class="btn btn-sm btn-secondary"
                onClick={() => moveSplit(safeSplitIdx, safeSplitIdx - 1)}
                disabled={safeSplitIdx === 0}
                aria-label={`Move ${split.name} left`}
                title="Move split left"
              >
                ← Move Left
              </button>
              <button
                type="button"
                class="btn btn-sm btn-secondary"
                onClick={() => moveSplit(safeSplitIdx, safeSplitIdx + 1)}
                disabled={safeSplitIdx >= state.workouts.length - 1}
                aria-label={`Move ${split.name} right`}
                title="Move split right"
              >
                Move Right →
              </button>
              <button
                type="button"
                class="btn btn-sm btn-secondary"
                onClick={() => duplicateSplit(safeSplitIdx)}
                disabled={state.workouts.length >= MAX_WORKOUT_SPLITS}
                title={
                  state.workouts.length >= MAX_WORKOUT_SPLITS
                    ? `Maximum of ${MAX_WORKOUT_SPLITS} splits reached`
                    : 'Duplicate split'
                }
              >
                Duplicate Split
              </button>
              {onJumpToSplit && (
                <button
                  type="button"
                  class="btn btn-sm btn-secondary"
                  onClick={() => onJumpToSplit(safeSplitIdx)}
                >
                  Use in Workout
                </button>
              )}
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
                  + Add Exercise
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
                        {onPreview3d && (
                          <button
                            type="button"
                            class="btn btn-sm btn-ghost"
                            onClick={() => onPreview3d(item)}
                          >
                            Preview
                          </button>
                        )}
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
              {split.exercises.length === 0 ? (
                <div class="empty-state">
                  <p class="empty-state-msg">No exercises in {split.name} yet.</p>
                  <button type="button" class="btn btn-sm btn-primary" onClick={addExercise}>
                    + Add Exercise
                  </button>
                </div>
              ) : (
                split.exercises.map((ex, exIdx) => {
                  const isExpanded = expandedExId === ex.id;
                  const mode: ExerciseMode = ex.mode === 'time' ? 'time' : 'reps';
                  const matched3d =
                    (ex.exercise3dId ? catalog.find((c) => c.id === ex.exercise3dId) : null) ??
                    findBest3dMatch(ex.name, catalog);
                  const moveTargetIdx = state.workouts.findIndex(
                    (w, i) => i !== safeSplitIdx && w.id === moveTargetSplitId
                  );
                  return (
                  <div key={ex.id} class={`editor-exercise-item ${isExpanded ? 'editor-exercise-expanded' : ''}`}>
                    <div class="editor-ex-summary">
                      <button
                        type="button"
                        class="editor-ex-toggle"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedExId(isExpanded ? null : ex.id)}
                      >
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
                                    void cacheExerciseOffline(nextId, preferredSex).catch(() => {});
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
                            {matched3d && onPreview3d && (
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
                          {state.workouts.length > 1 && (
                            <>
                              <label for={`move-split-${ex.id}`} class="visually-hidden">
                                Move {ex.name} to another split
                              </label>
                              <select
                                id={`move-split-${ex.id}`}
                                class="select-input move-split-select"
                                value={moveTargetSplitId}
                                onChange={(e) =>
                                  setMoveTargetSplitId((e.target as HTMLSelectElement).value)
                                }
                              >
                                <option value="">Move to...</option>
                                {state.workouts
                                  .filter((_, i) => i !== safeSplitIdx)
                                  .map((targetSplit) => (
                                    <option key={targetSplit.id} value={targetSplit.id}>
                                      {targetSplit.name}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                class="btn btn-sm btn-secondary"
                                disabled={moveTargetIdx < 0}
                                onClick={() => {
                                  if (moveTargetIdx >= 0) {
                                    moveExerciseToSplit(exIdx, moveTargetIdx);
                                  }
                                }}
                              >
                                Move
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })
              )}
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

          <button
            type="button"
            class="btn btn-secondary"
            onClick={exportSessionsCsv}
            disabled={state.history.length === 0}
          >
            Sessions CSV
          </button>

          <button
            type="button"
            class="btn btn-secondary"
            onClick={exportPrsCsv}
            disabled={state.prLog.length === 0}
          >
            PRs CSV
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
        {onApplyTemplate && (
          <div class="field-group template-library-section">
            <h3 class="subsection-title">Load Starter Template</h3>
            <div class="template-grid">
              {(Object.keys(STARTER_TEMPLATES) as TemplateKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  class="template-btn"
                  onClick={() => setPendingTemplateKey(key)}
                >
                  <strong>{STARTER_TEMPLATES[key].label}</strong>
                  <span>{STARTER_TEMPLATES[key].description}</span>
                </button>
              ))}
            </div>
          </div>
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
        open={pendingTemplate !== null}
        title={pendingTemplate ? `Load "${pendingTemplate.label}"?` : 'Load starter template?'}
        message="This replaces your current workout splits and resets completed sets. Matching Personal Records (PRs) are preserved by exercise name, along with your Level and History."
        confirmLabel="Load Template"
        destructive
        onConfirm={() => {
          const key = pendingTemplateKey;
          setPendingTemplateKey(null);
          if (key && onApplyTemplate) {
            onApplyTemplate(key, true);
            setSelectedSplitIdx(0);
            setExpandedExId(null);
          }
        }}
        onCancel={() => setPendingTemplateKey(null)}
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
