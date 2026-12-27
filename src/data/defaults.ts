import type { AppSettings, WorkoutAppState, WorkoutSplit } from '../types';

export const EXP_PER_SET = 10;
export const EXP_PER_LEVEL = 100;

export const AVAILABLE_ICONS = [
  { id: 'chest_1', label: 'Chest / Press' },
  { id: 'cable_1', label: 'Cable 1' },
  { id: 'cable_2', label: 'Cable 2' },
  { id: 'cable_3', label: 'Cable 3' },
  { id: 'cable_4', label: 'Cable 4' },
  { id: 'hand', label: 'Arm / Curl' },
  { id: 'leg_1', label: 'Legs 1' },
  { id: 'leg_2', label: 'Legs 2' },
  { id: 'cardio_1', label: 'Cardio 1' },
  { id: 'cardio_2', label: 'Cardio 2' },
] as const;

export const DEFAULT_SETTINGS: AppSettings = {
  soundEnabled: true,
  autoStartTimer: true,
  defaultRestSeconds: 90,
  preferredSex: 'male',
};

export const DEFAULT_WORKOUTS: WorkoutSplit[] = [
  {
    id: 'split-tricest',
    name: 'TRICEST',
    exercises: [
      { id: 'ex-chest-press', name: 'Chest Press', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'chest_1', exercise3dId: 'machine-chest-press' },
      { id: 'ex-chest-fly', name: 'Chest Fly', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'chest_1', exercise3dId: 'dumbbell-chest-fly' },
      { id: 'ex-tricep-pushdown', name: 'Tricep Pushdowns', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_2', iconAlt: 'cable_3', exercise3dId: 'cable-rope-pushdown' },
      { id: 'ex-tricep-overhead', name: 'Tricep Overhead Extension', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_2', iconAlt: 'cable_4', exercise3dId: 'cable-rope-overhead-tricep-extension' },
      { id: 'ex-cardio-1', name: 'Cardio', sets: 1, reps: 10, completedSets: 0, pr: 0, iconId: 'cardio_2', exercise3dId: 'treadmill-run' },
    ],
  },
  {
    id: 'split-biback',
    name: 'BIBACK',
    exercises: [
      { id: 'ex-lat-pulldown', name: 'Lat Pulldown', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'cable_3', exercise3dId: 'lat-pulldown' },
      { id: 'ex-seated-row', name: 'Seated Row', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'cable_4', exercise3dId: 'machine-seated-cable-row' },
      { id: 'ex-preacher', name: 'Preacher Curl', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'hand', exercise3dId: 'ez-bar-preacher-curl' },
      { id: 'ex-cable-pull-aparts', name: 'Cable Band Pull Aparts', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'cable_2', iconAlt: 'cable_3', exercise3dId: 'band-high-face-pull' },
      { id: 'ex-cable-hammer', name: 'Cable Hammer Curl', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'cable_1', iconAlt: 'cable_4', exercise3dId: 'dumbbell-hammer-curl' },
      { id: 'ex-cardio-2', name: 'Cardio', sets: 1, reps: 10, completedSets: 0, pr: 0, iconId: 'cardio_1', exercise3dId: 'treadmill-run' },
    ],
  },
  {
    id: 'split-shoug',
    name: 'Shoug',
    exercises: [
      { id: 'ex-leg-press', name: 'Leg Press', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1', exercise3dId: 'machine-leg-press' },
      { id: 'ex-lunges', name: 'Lunges', sets: 2, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1', exercise3dId: 'forward-lunge' },
      { id: 'ex-assisted-squats', name: 'Assisted Squats', sets: 1, reps: 20, completedSets: 0, pr: 0, iconId: 'leg_2', exercise3dId: 'bodyweight-squat' },
      { id: 'ex-leg-extension', name: 'Leg Extension', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1', exercise3dId: 'machine-leg-extension' },
      { id: 'ex-reverse-leg-curls', name: 'Reverse Leg Curls', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1', exercise3dId: 'lying-leg-curl' },
      { id: 'ex-calf-raise', name: 'Calf Raise', sets: 1, reps: 30, completedSets: 0, pr: 0, iconId: 'leg_2', exercise3dId: 'single-leg-standing-calf-raise' },
      { id: 'ex-shoulder-press', name: 'Shoulder Press', sets: 2, reps: 15, completedSets: 0, pr: 0, iconId: 'chest_1', exercise3dId: 'dumbbell-seated-overhead-press' },
      { id: 'ex-facepulls', name: 'FacePulls', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_1', iconAlt: 'cable_3', exercise3dId: 'cable-rope-face-pulls' },
      { id: 'ex-cable-lateral', name: 'Cable Lateral Raise', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_2', iconAlt: 'cable_4', exercise3dId: 'cable-low-single-arm-lateral-raise' },
      { id: 'ex-cable-front', name: 'Cable Front Raise', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_1', iconAlt: 'cable_4', exercise3dId: 'cable-front-raise' },
    ],
  },
];

export function createDefaultState(): WorkoutAppState {
  return {
    version: 2,
    level: 1,
    exp: 0,
    activeSplitIndex: 0,
    workouts: structuredClone(DEFAULT_WORKOUTS),
    history: [],
    prLog: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}
