import { createDefaultState, DEFAULT_SETTINGS } from './data/defaults';
import type { WorkoutAppState, WorkoutSplit } from './types';

const STORAGE_KEY = 'workoutTracker.v2';
const LEGACY_KEY = 'workoutData';

interface LegacyExercise {
  name?: string;
  sets?: number;
  reps?: number;
  completedSets?: number;
  icon_id?: string;
  icon_alt?: string;
  pr?: number;
}

interface LegacyWorkout {
  name?: string;
  exercises?: LegacyExercise[];
}

interface LegacyData {
  level?: number;
  exp?: number;
  workouts?: LegacyWorkout[];
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function migrateLegacy(raw: LegacyData): WorkoutAppState {
  const base = createDefaultState();
  const workouts: WorkoutSplit[] = Array.isArray(raw.workouts) && raw.workouts.length > 0
    ? raw.workouts.map((w) => ({
        id: makeId('split'),
        name: (w.name ?? 'Workout').trim() || 'Workout',
        exercises: Array.isArray(w.exercises)
          ? w.exercises.map((ex) => ({
              id: makeId('ex'),
              name: (ex.name ?? 'Exercise').trim() || 'Exercise',
              sets: Math.max(1, Number(ex.sets) || 3),
              reps: Math.max(1, Number(ex.reps) || 10),
              completedSets: Math.max(0, Number(ex.completedSets) || 0),
              pr: Math.max(0, Number(ex.pr) || 0),
              iconId: ex.icon_id || 'chest_1',
              iconAlt: ex.icon_alt || undefined,
            }))
          : [],
      }))
    : base.workouts;

  return {
    ...base,
    level: Math.max(1, Number(raw.level) || 1),
    exp: Math.max(0, Number(raw.exp) || 0) % 100,
    workouts,
  };
}

export function loadState(): WorkoutAppState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<WorkoutAppState>;
      if (parsed && parsed.version === 2 && Array.isArray(parsed.workouts)) {
        const defaults = createDefaultState();
        return {
          ...defaults,
          ...parsed,
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
          history: Array.isArray(parsed.history) ? parsed.history : [],
          prLog: Array.isArray(parsed.prLog) ? parsed.prLog : [],
        };
      }
    }

    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const migrated = migrateLegacy(JSON.parse(legacy) as LegacyData);
      saveState(migrated);
      return migrated;
    }
  } catch {
    // Fall back to defaults on corrupt storage
  }
  return createDefaultState();
}

export function saveState(state: WorkoutAppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function parseImportedState(jsonText: string): WorkoutAppState {
  const parsed = JSON.parse(jsonText) as Partial<WorkoutAppState> & LegacyData;
  if (parsed && parsed.version === 2 && Array.isArray(parsed.workouts)) {
    const defaults = createDefaultState();
    return {
      ...defaults,
      ...parsed,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      history: Array.isArray(parsed.history) ? parsed.history : [],
      prLog: Array.isArray(parsed.prLog) ? parsed.prLog : [],
    };
  }
  if (parsed && Array.isArray(parsed.workouts)) {
    return migrateLegacy(parsed);
  }
  throw new Error('Invalid workout data format');
}
