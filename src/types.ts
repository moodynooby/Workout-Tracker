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
  preferredSex?: 'male' | 'female';
}

export interface WorkoutAppState {
  version: 2;
  level: number;
  exp: number;
  activeSplitIndex: number;
  workouts: WorkoutSplit[];
  history: SessionLog[];
  prLog: PrMilestone[];
  settings: AppSettings;
}
