import type { AppSettings, WorkoutAppState, WorkoutSplit } from '../types';

export const EXP_PER_SET = 10;
export const EXP_PER_LEVEL = 100;
export const MAX_WORKOUT_SPLITS = 50;

export const AVAILABLE_ICONS = [
  { id: 'chest_1', label: 'Chest / Press' },
  { id: 'cable_1', label: 'Cable A' },
  { id: 'cable_2', label: 'Cable B' },
  { id: 'cable_3', label: 'Cable High' },
  { id: 'cable_4', label: 'Cable Row' },
  { id: 'hand', label: 'Arm / Curl' },
  { id: 'leg_1', label: 'Leg Machine' },
  { id: 'leg_2', label: 'Squat / Calf' },
  { id: 'cardio_1', label: 'Cardio Run' },
  { id: 'cardio_2', label: 'Cardio Bike' },
] as const;

export const DEFAULT_SETTINGS: AppSettings = {
  soundEnabled: true,
  autoStartTimer: true,
  defaultRestSeconds: 90,
  theme: 'system',
  unit: 'kg',
  weightStep: 2.5,
  keepAwake: false,
  collapseCompleted: false,
  onboardingDone: false,
};

export const DEFAULT_WORKOUTS: WorkoutSplit[] = [
  {
    id: 'split-tricest',
    name: 'TRICEST',
    exercises: [
      { id: 'ex-chest-press', name: 'Chest Press', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'chest_1' },
      { id: 'ex-chest-fly', name: 'Chest Fly', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'chest_1' },
      { id: 'ex-tricep-pushdown', name: 'Tricep Pushdowns', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_2', iconAlt: 'cable_3' },
      { id: 'ex-tricep-overhead', name: 'Tricep Overhead Extension', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_2', iconAlt: 'cable_4' },
      { id: 'ex-cardio-1', name: 'Cardio', sets: 1, reps: 10, completedSets: 0, pr: 0, iconId: 'cardio_2', mode: 'time' },
    ],
  },
  {
    id: 'split-biback',
    name: 'BIBACK',
    exercises: [
      { id: 'ex-lat-pulldown', name: 'Lat Pulldown', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'cable_3' },
      { id: 'ex-seated-row', name: 'Seated Row', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'cable_4' },
      { id: 'ex-preacher', name: 'Preacher Curl', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'hand' },
      { id: 'ex-cable-pull-aparts', name: 'Cable Band Pull Aparts', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'cable_2', iconAlt: 'cable_3' },
      { id: 'ex-cable-hammer', name: 'Cable Hammer Curl', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'cable_1', iconAlt: 'cable_4' },
      { id: 'ex-cardio-2', name: 'Cardio', sets: 1, reps: 10, completedSets: 0, pr: 0, iconId: 'cardio_1', mode: 'time' },
    ],
  },
  {
    id: 'split-shoug',
    name: 'Shoug',
    exercises: [
      { id: 'ex-leg-press', name: 'Leg Press', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1' },
      { id: 'ex-lunges', name: 'Lunges', sets: 2, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1' },
      { id: 'ex-assisted-squats', name: 'Assisted Squats', sets: 1, reps: 20, completedSets: 0, pr: 0, iconId: 'leg_2' },
      { id: 'ex-leg-extension', name: 'Leg Extension', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1' },
      { id: 'ex-reverse-leg-curls', name: 'Reverse Leg Curls', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1' },
      { id: 'ex-calf-raise', name: 'Calf Raise', sets: 1, reps: 30, completedSets: 0, pr: 0, iconId: 'leg_2' },
      { id: 'ex-shoulder-press', name: 'Shoulder Press', sets: 2, reps: 15, completedSets: 0, pr: 0, iconId: 'chest_1' },
      { id: 'ex-facepulls', name: 'FacePulls', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_1', iconAlt: 'cable_3' },
      { id: 'ex-cable-lateral', name: 'Cable Lateral Raise', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_2', iconAlt: 'cable_4' },
      { id: 'ex-cable-front', name: 'Cable Front Raise', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_1', iconAlt: 'cable_4' },
    ],
  },
];

export const STARTER_TEMPLATES = {
  default: {
    label: 'Default (TRICEST / BIBACK / Shoug)',
    description: 'Preloaded splits with cable, leg, and cardio exercises.',
    workouts: (): WorkoutSplit[] => structuredClone(DEFAULT_WORKOUTS),
  },
  ppl: {
    label: 'Push / Pull / Legs',
    description: 'Classic 3-day balanced split.',
    workouts: (): WorkoutSplit[] => [
      {
        id: 'split-push',
        name: 'Push',
        exercises: [
          { id: 'ex-ppl-bp', name: 'Chest Press', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'chest_1' },
          { id: 'ex-ppl-ohp', name: 'Shoulder Press', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'chest_1' },
          { id: 'ex-ppl-fly', name: 'Chest Fly', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'chest_1' },
          { id: 'ex-ppl-lat', name: 'Lateral Raise', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'cable_2' },
          { id: 'ex-ppl-tri', name: 'Tricep Pushdown', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'cable_3' },
        ],
      },
      {
        id: 'split-pull',
        name: 'Pull',
        exercises: [
          { id: 'ex-ppl-pd', name: 'Lat Pulldown', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_3' },
          { id: 'ex-ppl-row', name: 'Seated Row', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_4' },
          { id: 'ex-ppl-fp', name: 'Face Pulls', sets: 3, reps: 15, completedSets: 0, pr: 0, iconId: 'cable_1' },
          { id: 'ex-ppl-curl', name: 'Bicep Curl', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'hand' },
        ],
      },
      {
        id: 'split-legs',
        name: 'Legs',
        exercises: [
          { id: 'ex-ppl-lp', name: 'Leg Press', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1' },
          { id: 'ex-ppl-sq', name: 'Squats', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_2' },
          { id: 'ex-ppl-le', name: 'Leg Extension', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'leg_1' },
          { id: 'ex-ppl-calf', name: 'Calf Raise', sets: 3, reps: 15, completedSets: 0, pr: 0, iconId: 'leg_2' },
          { id: 'ex-ppl-cardio', name: 'Cardio', sets: 1, reps: 10, completedSets: 0, pr: 0, iconId: 'cardio_1', mode: 'time' },
        ],
      },
    ],
  },
  upperLower: {
    label: 'Upper / Lower',
    description: 'Simple 2-day full-body split.',
    workouts: (): WorkoutSplit[] => [
      {
        id: 'split-upper',
        name: 'Upper',
        exercises: [
          { id: 'ex-ul-cp', name: 'Chest Press', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'chest_1' },
          { id: 'ex-ul-row', name: 'Seated Row', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_4' },
          { id: 'ex-ul-pd', name: 'Lat Pulldown', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'cable_3' },
          { id: 'ex-ul-sp', name: 'Shoulder Press', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'chest_1' },
          { id: 'ex-ul-arm', name: 'Cable Curl', sets: 2, reps: 12, completedSets: 0, pr: 0, iconId: 'hand' },
        ],
      },
      {
        id: 'split-lower',
        name: 'Lower',
        exercises: [
          { id: 'ex-ul-lp', name: 'Leg Press', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1' },
          { id: 'ex-ul-lunges', name: 'Lunges', sets: 3, reps: 10, completedSets: 0, pr: 0, iconId: 'leg_1' },
          { id: 'ex-ul-rc', name: 'Reverse Leg Curls', sets: 3, reps: 12, completedSets: 0, pr: 0, iconId: 'leg_1' },
          { id: 'ex-ul-calf', name: 'Calf Raise', sets: 2, reps: 20, completedSets: 0, pr: 0, iconId: 'leg_2' },
        ],
      },
    ],
  },
  blank: {
    label: 'Start Blank',
    description: 'Create your own splits from scratch.',
    workouts: (): WorkoutSplit[] => [
      { id: 'split-day-1', name: 'Day 1', exercises: [] },
    ],
  },
} as const;

export function createDefaultState(): WorkoutAppState {
  return {
    schemaVersion: 3,
    level: 1,
    exp: 0,
    activeSplitIndex: 0,
    workouts: structuredClone(DEFAULT_WORKOUTS),
    history: [],
    prLog: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}
