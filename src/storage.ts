import { createDefaultState, DEFAULT_SETTINGS, EXP_PER_LEVEL } from './data/defaults';
import type {
  AppSettings,
  Exercise,
  PrMilestone,
  SessionLog,
  ThemePreference,
  WeightUnit,
  WorkoutAppState,
  WorkoutSplit,
} from './types';

const STORAGE_KEY = 'workoutTracker.v3';

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function sanitizeSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const theme: ThemePreference =
    raw?.theme === 'light' || raw?.theme === 'dark' || raw?.theme === 'system'
      ? raw.theme
      : DEFAULT_SETTINGS.theme;
  const unit: WeightUnit = raw?.unit === 'lb' || raw?.unit === 'kg' ? raw.unit : DEFAULT_SETTINGS.unit;
  const stepCandidate = Number(raw?.weightStep);
  const weightStep =
    stepCandidate === 1.25 || stepCandidate === 2.5 || stepCandidate === 5
      ? stepCandidate
      : DEFAULT_SETTINGS.weightStep;
  const restCandidate = Math.trunc(Number(raw?.defaultRestSeconds) || DEFAULT_SETTINGS.defaultRestSeconds);
  const defaultRestSeconds = Math.min(600, Math.max(15, restCandidate));

  return {
    soundEnabled: typeof raw?.soundEnabled === 'boolean' ? raw.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    autoStartTimer: typeof raw?.autoStartTimer === 'boolean' ? raw.autoStartTimer : DEFAULT_SETTINGS.autoStartTimer,
    defaultRestSeconds,
    theme,
    unit,
    weightStep,
    keepAwake: typeof raw?.keepAwake === 'boolean' ? raw.keepAwake : DEFAULT_SETTINGS.keepAwake,
    collapseCompleted:
      typeof raw?.collapseCompleted === 'boolean'
        ? raw.collapseCompleted
        : DEFAULT_SETTINGS.collapseCompleted,
    onboardingDone:
      typeof raw?.onboardingDone === 'boolean' ? raw.onboardingDone : DEFAULT_SETTINGS.onboardingDone,
  };
}

function sanitizeExercise(raw: Partial<Exercise>): Exercise {
  const ex: Exercise = {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 64) : makeId('ex'),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 120) : 'Exercise',
    sets: Math.max(1, Math.min(50, Math.trunc(Number(raw.sets) || 3))),
    reps: Math.max(1, Math.min(500, Math.trunc(Number(raw.reps) || 10))),
    completedSets: Math.max(0, Math.min(100, Math.trunc(Number(raw.completedSets) || 0))),
    pr: Math.max(0, Math.min(2000, Math.round((Number(raw.pr) || 0) * 100) / 100)),
    iconId: typeof raw.iconId === 'string' && raw.iconId.trim() ? raw.iconId.trim().slice(0, 32) : 'chest_1',
  };
  if (typeof raw.iconAlt === 'string' && raw.iconAlt.trim()) ex.iconAlt = raw.iconAlt.trim().slice(0, 32);
  if (typeof raw.exercise3dId === 'string' && raw.exercise3dId.trim()) {
    ex.exercise3dId = raw.exercise3dId.trim().slice(0, 120);
  }
  if (raw.mode === 'time' || raw.mode === 'reps') ex.mode = raw.mode;
  if (typeof raw.workingWeight === 'number' && Number.isFinite(raw.workingWeight) && raw.workingWeight >= 0) {
    ex.workingWeight = Math.min(2000, Math.round(raw.workingWeight * 100) / 100);
  }
  if (typeof raw.restSeconds === 'number' && Number.isFinite(raw.restSeconds) && raw.restSeconds > 0) {
    ex.restSeconds = Math.min(600, Math.max(15, Math.trunc(raw.restSeconds)));
  }
  if (typeof raw.notes === 'string' && raw.notes.trim()) {
    ex.notes = raw.notes.slice(0, 240);
  }
  return ex;
}

export function sanitizeWorkouts(raw: unknown): WorkoutSplit[] {
  if (!Array.isArray(raw)) return createDefaultState().workouts;
  return raw
    .slice(0, 50)
    .filter((w): w is Partial<WorkoutSplit> => Boolean(w && typeof w === 'object'))
    .map((w) => ({
      id: typeof w.id === 'string' && w.id.trim() ? w.id.trim().slice(0, 64) : makeId('split'),
      name: typeof w.name === 'string' && w.name.trim() ? w.name.trim().slice(0, 80) : 'Workout',
      exercises: Array.isArray(w.exercises)
        ? (w.exercises as unknown[])
            .slice(0, 50)
            .filter((ex): ex is Partial<Exercise> => Boolean(ex && typeof ex === 'object'))
            .map(sanitizeExercise)
        : [],
    }));
}

export function sanitizeSessionLog(raw: Partial<SessionLog>): SessionLog {
  const entry: SessionLog = {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.slice(0, 128) : makeId('sess'),
    splitName: typeof raw.splitName === 'string' && raw.splitName.trim() ? raw.splitName.trim().slice(0, 120) : 'Workout',
    completedAt: typeof raw.completedAt === 'string' && raw.completedAt ? raw.completedAt.slice(0, 64) : new Date().toISOString(),
    totalSetsCompleted: Math.max(0, Math.min(500, Math.trunc(Number(raw.totalSetsCompleted) || 0))),
    totalSetsTarget: Math.max(0, Math.min(500, Math.trunc(Number(raw.totalSetsTarget) || 0))),
    expEarned: Math.max(0, Math.min(5000, Math.trunc(Number(raw.expEarned) || 0))),
  };
  if (typeof raw.durationSeconds === 'number' && Number.isFinite(raw.durationSeconds) && raw.durationSeconds >= 0) {
    entry.durationSeconds = Math.min(86400, Math.trunc(raw.durationSeconds));
  }
  if (typeof raw.prsHit === 'number' && Number.isFinite(raw.prsHit) && raw.prsHit >= 0) {
    entry.prsHit = Math.min(100, Math.trunc(raw.prsHit));
  }
  return entry;
}

export function sanitizePrMilestone(raw: Partial<PrMilestone>): PrMilestone {
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.slice(0, 128) : makeId('pr'),
    exerciseName:
      typeof raw.exerciseName === 'string' && raw.exerciseName.trim()
        ? raw.exerciseName.trim().slice(0, 120)
        : 'Exercise',
    weightKg: Math.max(0, Math.min(2000, Math.round((Number(raw.weightKg) || 0) * 100) / 100)),
    previousKg: Math.max(0, Math.min(2000, Math.round((Number(raw.previousKg) || 0) * 100) / 100)),
    recordedAt: typeof raw.recordedAt === 'string' && raw.recordedAt ? raw.recordedAt.slice(0, 64) : new Date().toISOString(),
  };
}

export function loadState(): WorkoutAppState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<WorkoutAppState>;
      if (parsed && parsed.schemaVersion === 3 && Array.isArray(parsed.workouts)) {
        const workouts = sanitizeWorkouts(parsed.workouts);
        return {
          schemaVersion: 3,
          level: Math.max(1, Math.min(10000, Math.trunc(Number(parsed.level) || 1))),
          exp: Math.max(0, Math.min(EXP_PER_LEVEL - 1, Math.trunc(Number(parsed.exp) || 0))),
          activeSplitIndex: Math.max(
            0,
            Math.min(Math.max(0, workouts.length - 1), Math.trunc(Number(parsed.activeSplitIndex) || 0))
          ),
          workouts,
          history: Array.isArray(parsed.history) ? parsed.history.map(sanitizeSessionLog) : [],
          prLog: Array.isArray(parsed.prLog) ? parsed.prLog.map(sanitizePrMilestone) : [],
          settings: sanitizeSettings(parsed.settings),
        };
      }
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

export function clearLocalState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function parseImportedState(jsonText: string): WorkoutAppState {
  const parsed = JSON.parse(jsonText) as Partial<WorkoutAppState>;
  if (!parsed || parsed.schemaVersion !== 3 || !Array.isArray(parsed.workouts)) {
    throw new Error('Expected a Workout Tracker v3 JSON export.');
  }
  const workouts = sanitizeWorkouts(parsed.workouts);
  return {
    schemaVersion: 3,
    level: Math.max(1, Math.min(10000, Math.trunc(Number(parsed.level) || 1))),
    exp: Math.max(0, Math.min(EXP_PER_LEVEL - 1, Math.trunc(Number(parsed.exp) || 0))),
    activeSplitIndex: Math.max(
      0,
      Math.min(Math.max(0, workouts.length - 1), Math.trunc(Number(parsed.activeSplitIndex) || 0))
    ),
    workouts,
    history: Array.isArray(parsed.history)
      ? parsed.history
          .map(sanitizeSessionLog)
          .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
      : [],
    prLog: Array.isArray(parsed.prLog)
      ? parsed.prLog
          .map(sanitizePrMilestone)
          .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      : [],
    settings: sanitizeSettings(parsed.settings),
  };
}

export function totalExpPoints(state: Pick<WorkoutAppState, 'level' | 'exp'>): number {
  return (Math.max(1, state.level) - 1) * EXP_PER_LEVEL + Math.max(0, state.exp);
}

export function applyExpDelta(level: number, exp: number, delta: number): { level: number; exp: number } {
  const nextTotal = Math.max(0, (Math.max(1, level) - 1) * EXP_PER_LEVEL + exp + delta);
  return {
    level: Math.min(10000, Math.floor(nextTotal / EXP_PER_LEVEL) + 1),
    exp: nextTotal % EXP_PER_LEVEL,
  };
}

export function hasMeaningfulLocalProgress(state: WorkoutAppState): boolean {
  if (state.history.length > 0 || state.prLog.length > 0) return true;
  if (totalExpPoints(state) > 0) return true;
  return state.workouts.some((w) =>
    w.exercises.some((ex) => ex.completedSets > 0 || ex.pr > 0 || (ex.workingWeight ?? 0) > 0)
  );
}

export function mergeWorkoutStates(local: WorkoutAppState, cloud: WorkoutAppState): WorkoutAppState {
  // Union history & prLog by id, newest first
  const historyMap = new Map<string, SessionLog>();
  for (const item of [...cloud.history, ...local.history]) {
    historyMap.set(item.id, item);
  }
  const history = Array.from(historyMap.values()).sort((a, b) =>
    b.completedAt.localeCompare(a.completedAt)
  );

  const prMapById = new Map<string, PrMilestone>();
  for (const item of [...cloud.prLog, ...local.prLog]) {
    prMapById.set(item.id, item);
  }
  const prLog = Array.from(prMapById.values()).sort((a, b) =>
    b.recordedAt.localeCompare(a.recordedAt)
  );

  const normalizeName = (name: string) => name.trim().toLowerCase();

  // Preserve highest PR & latest working weight per exercise name
  const bestPr = new Map<string, number>();
  const localCompleted = new Map<string, number>();
  const localWorking = new Map<string, number>();
  for (const w of [...cloud.workouts, ...local.workouts]) {
    for (const ex of w.exercises) {
      const key = normalizeName(ex.name);
      bestPr.set(key, Math.max(bestPr.get(key) ?? 0, ex.pr));
    }
  }
  for (const w of local.workouts) {
    for (const ex of w.exercises) {
      const key = normalizeName(ex.name);
      if (ex.completedSets > 0) localCompleted.set(key, Math.max(localCompleted.get(key) ?? 0, ex.completedSets));
      if ((ex.workingWeight ?? 0) > 0) localWorking.set(key, ex.workingWeight!);
    }
  }

  const matchedLocalSplitIndices = new Set<number>();
  const mergedWorkouts: WorkoutSplit[] = cloud.workouts.map((cw) => {
    const cwName = normalizeName(cw.name);
    let matchedSplitIdx = local.workouts.findIndex(
      (lw, idx) => !matchedLocalSplitIndices.has(idx) && lw.id === cw.id
    );
    if (matchedSplitIdx === -1) {
      matchedSplitIdx = local.workouts.findIndex(
        (lw, idx) => !matchedLocalSplitIndices.has(idx) && normalizeName(lw.name) === cwName
      );
    }

    const matchedLocalSplit = matchedSplitIdx !== -1 ? local.workouts[matchedSplitIdx] : undefined;
    if (matchedSplitIdx !== -1) matchedLocalSplitIndices.add(matchedSplitIdx);

    const matchedLocalExIndices = new Set<number>();
    const cloudExerciseIds = new Set(cw.exercises.map((ex) => ex.id));
    const cloudExerciseNames = new Set(cw.exercises.map((ex) => normalizeName(ex.name)));

    const mergedExercises: Exercise[] = cw.exercises.map((ex) => {
      const key = normalizeName(ex.name);
      let matchedEx: Exercise | undefined;
      if (matchedLocalSplit) {
        let matchedExIdx = matchedLocalSplit.exercises.findIndex(
          (lex, idx) => !matchedLocalExIndices.has(idx) && lex.id === ex.id
        );
        if (matchedExIdx === -1) {
          matchedExIdx = matchedLocalSplit.exercises.findIndex(
            (lex, idx) => !matchedLocalExIndices.has(idx) && normalizeName(lex.name) === key
          );
        }
        if (matchedExIdx !== -1) {
          matchedLocalExIndices.add(matchedExIdx);
          matchedEx = matchedLocalSplit.exercises[matchedExIdx];
        }
      }

      const nextCompleted = Math.max(ex.completedSets, matchedEx?.completedSets ?? 0, localCompleted.get(key) ?? 0);
      const nextPr = Math.max(ex.pr, matchedEx?.pr ?? 0, bestPr.get(key) ?? 0);
      const nextWorking =
        ex.workingWeight ??
        (matchedEx && (matchedEx.workingWeight ?? 0) > 0 ? matchedEx.workingWeight : undefined) ??
        localWorking.get(key);

      return {
        ...ex,
        completedSets: nextCompleted,
        pr: nextPr,
        ...(nextWorking !== undefined ? { workingWeight: nextWorking } : {}),
      };
    });

    if (matchedLocalSplit) {
      for (let i = 0; i < matchedLocalSplit.exercises.length && mergedExercises.length < 50; i++) {
        if (matchedLocalExIndices.has(i)) continue;
        const lex = matchedLocalSplit.exercises[i];
        const key = normalizeName(lex.name);
        if (cloudExerciseIds.has(lex.id) || cloudExerciseNames.has(key)) continue;
        mergedExercises.push({
          ...lex,
          pr: Math.max(lex.pr, bestPr.get(key) ?? 0),
        });
      }
    }

    return {
      ...cw,
      exercises: mergedExercises.slice(0, 50),
    };
  });

  for (let i = 0; i < local.workouts.length && mergedWorkouts.length < 50; i++) {
    if (matchedLocalSplitIndices.has(i)) continue;
    const lw = local.workouts[i];
    mergedWorkouts.push({
      ...lw,
      exercises: lw.exercises.slice(0, 50).map((ex) => ({
        ...ex,
        pr: Math.max(ex.pr, bestPr.get(normalizeName(ex.name)) ?? 0),
      })),
    });
  }

  const workouts = mergedWorkouts.slice(0, 50);

  const localXp = totalExpPoints(local);
  const cloudXp = totalExpPoints(cloud);
  const bestXp = localXp >= cloudXp ? local : cloud;

  return {
    schemaVersion: 3,
    level: bestXp.level,
    exp: bestXp.exp,
    activeSplitIndex: Math.min(cloud.activeSplitIndex, Math.max(0, workouts.length - 1)),
    workouts,
    history,
    prLog,
    settings: sanitizeSettings({ ...cloud.settings, onboardingDone: cloud.settings.onboardingDone || local.settings.onboardingDone }),
  };
}
