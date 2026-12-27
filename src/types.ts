export type ExerciseMode = 'reps' | 'time';
export type ThemePreference = 'system' | 'light' | 'dark';
export type WeightUnit = 'kg' | 'lb';

export interface Exercise {
  id: string;
  name: string;
  sets: number;
  reps: number;
  completedSets: number;
  pr: number;
  iconId?: string;
  iconAlt?: string;
  exercise3dId?: string;
  mode?: ExerciseMode;
  workingWeight?: number;
  restSeconds?: number;
  notes?: string;
}

export interface WorkoutSplit {
  id: string;
  name: string;
  exercises: Exercise[];
}

export interface SessionLog {
  id: string;
  splitName: string;
  completedAt: string;
  totalSetsCompleted: number;
  totalSetsTarget: number;
  expEarned: number;
  durationSeconds?: number;
  prsHit?: number;
}

export interface PrMilestone {
  id: string;
  exerciseName: string;
  weightKg: number;
  previousKg: number;
  recordedAt: string;
}

export interface AppSettings {
  soundEnabled: boolean;
  autoStartTimer: boolean;
  defaultRestSeconds: number;
  theme: ThemePreference;
  unit: WeightUnit;
  weightStep: number;
  keepAwake: boolean;
  collapseCompleted: boolean;
  onboardingDone: boolean;
}

export interface WorkoutAppState {
  schemaVersion: 3;
  level: number;
  exp: number;
  activeSplitIndex: number;
  workouts: WorkoutSplit[];
  history: SessionLog[];
  prLog: PrMilestone[];
  settings: AppSettings;
}

export interface SessionSummaryData {
  splitName: string;
  totalSetsCompleted: number;
  totalSetsTarget: number;
  expEarned: number;
  durationSeconds: number;
  prsHit: number;
  leveledUpTo: number | null;
  nextSplitIndex: number | null;
  nextSplitName: string | null;
  completedAt?: string;
}

export interface SyncConflictData {
  local: WorkoutAppState;
  cloud: WorkoutAppState;
}
