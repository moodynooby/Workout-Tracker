import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getFirestore,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { DEFAULT_SETTINGS } from './data/defaults';
import type { WorkoutAppState } from './types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationType = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export async function signInWithGoogle(): Promise<User | null> {
  if (window.location.hostname === '127.0.0.1') {
    window.location.replace(getStandaloneUrl());
    return null;
  }
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, cb);
}

function toFirestorePayload(uid: string, state: WorkoutAppState) {
  return {
    uid,
    version: 2,
    level: Math.min(10000, Math.max(1, Math.trunc(state.level))),
    exp: Math.min(99, Math.max(0, Math.trunc(state.exp))),
    activeSplitIndex: Math.min(29, Math.max(0, Math.trunc(state.activeSplitIndex))),
    workouts: state.workouts.slice(0, 30).map((w) => ({
      ...w,
      exercises: w.exercises.map((ex) => {
        const clean: Record<string, unknown> = {
          id: ex.id,
          name: ex.name,
          sets: ex.sets,
          reps: ex.reps,
          completedSets: ex.completedSets,
          pr: ex.pr,
          iconId: ex.iconId,
        };
        if (ex.iconAlt) clean.iconAlt = ex.iconAlt;
        return clean;
      }),
    })),
    history: state.history.slice(0, 100),
    prLog: state.prLog.slice(0, 100),
    settings: {
      soundEnabled: Boolean(state.settings.soundEnabled),
      autoStartTimer: Boolean(state.settings.autoStartTimer),
      defaultRestSeconds: Math.min(
        600,
        Math.max(15, Math.trunc(state.settings.defaultRestSeconds || 90))
      ),
    },
    updatedAt: new Date().toISOString(),
  };
}

export async function saveUserWorkoutState(
  uid: string,
  state: WorkoutAppState
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), toFirestorePayload(uid, state));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeUserWorkoutState(
  uid: string,
  onData: (cloudState: WorkoutAppState | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        version: 2,
        level: Number(d.level) || 1,
        exp: Number(d.exp) || 0,
        activeSplitIndex: Number(d.activeSplitIndex) || 0,
        workouts: Array.isArray(d.workouts) ? d.workouts : [],
        history: Array.isArray(d.history) ? d.history : [],
        prLog: Array.isArray(d.prLog) ? d.prLog : [],
        settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}
