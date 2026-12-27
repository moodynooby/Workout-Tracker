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
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  sanitizePrMilestone,
  sanitizeSessionLog,
  sanitizeSettings,
  sanitizeWorkouts,
} from './storage';
import type { PrMilestone, SessionLog, WorkoutAppState } from './types';

const app = initializeApp(firebaseConfig);

function createFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestore();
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

function toProfilePayload(uid: string, state: WorkoutAppState) {
  const cleanSettings = sanitizeSettings(state.settings);
  const workouts = state.workouts.slice(0, 50).map((w) => ({
    id: w.id.slice(0, 64),
    name: w.name.slice(0, 80),
    exercises: w.exercises.slice(0, 50).map((ex) => {
      const clean: Record<string, unknown> = {
        id: ex.id.slice(0, 64),
        name: ex.name.slice(0, 120),
        sets: ex.sets,
        reps: ex.reps,
        completedSets: ex.completedSets,
        pr: ex.pr,
        iconId: (ex.iconId ?? 'chest_1').slice(0, 32),
      };
      if (ex.iconAlt) clean.iconAlt = ex.iconAlt.slice(0, 32);
      if (ex.exercise3dId) clean.exercise3dId = ex.exercise3dId.slice(0, 120);
      if (ex.mode) clean.mode = ex.mode;
      if (ex.workingWeight !== undefined) clean.workingWeight = ex.workingWeight;
      if (ex.restSeconds !== undefined) clean.restSeconds = ex.restSeconds;
      if (ex.notes) clean.notes = ex.notes.slice(0, 240);
      return clean;
    }),
  }));
  const maxIdx = Math.max(0, workouts.length - 1);
  return {
    uid,
    schemaVersion: 3,
    level: Math.min(10000, Math.max(1, Math.trunc(state.level))),
    exp: Math.min(99, Math.max(0, Math.trunc(state.exp))),
    activeSplitIndex: Math.min(maxIdx, Math.max(0, Math.trunc(state.activeSplitIndex))),
    workouts,
    settings: cleanSettings,
    updatedAt: new Date().toISOString(),
  };
}

function toSessionPayload(uid: string, entry: SessionLog) {
  const clean: Record<string, unknown> = {
    id: entry.id,
    uid,
    splitName: entry.splitName.slice(0, 120),
    completedAt: entry.completedAt.slice(0, 64),
    totalSetsCompleted: Math.min(500, Math.max(0, Math.trunc(entry.totalSetsCompleted))),
    totalSetsTarget: Math.min(500, Math.max(0, Math.trunc(entry.totalSetsTarget))),
    expEarned: Math.min(5000, Math.max(0, Math.trunc(entry.expEarned))),
  };
  if (entry.durationSeconds !== undefined) {
    clean.durationSeconds = Math.min(86400, Math.max(0, Math.trunc(entry.durationSeconds)));
  }
  if (entry.prsHit !== undefined) {
    clean.prsHit = Math.min(100, Math.max(0, Math.trunc(entry.prsHit)));
  }
  return clean;
}

function toPrPayload(uid: string, entry: PrMilestone) {
  return {
    id: entry.id,
    uid,
    exerciseName: entry.exerciseName.slice(0, 120),
    weightKg: Math.min(2000, Math.max(0, Math.round(entry.weightKg * 100) / 100)),
    previousKg: Math.min(2000, Math.max(0, Math.round(entry.previousKg * 100) / 100)),
    recordedAt: entry.recordedAt.slice(0, 64),
  };
}

export async function fetchCloudWorkoutState(uid: string): Promise<WorkoutAppState | null> {
  const profilePath = `users/${uid}`;
  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    if (!profileSnap.exists()) return null;
    const d = profileSnap.data();
    if (d.schemaVersion !== 3) return null;

    const [historySnap, prSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'history'), orderBy('completedAt', 'desc'))),
      getDocs(query(collection(db, 'users', uid, 'prLog'), orderBy('recordedAt', 'desc'))),
    ]);

    return {
      schemaVersion: 3,
      level: Math.max(1, Math.min(10000, Math.trunc(Number(d.level) || 1))),
      exp: Math.max(0, Math.min(99, Math.trunc(Number(d.exp) || 0))),
      activeSplitIndex: Math.max(0, Math.trunc(Number(d.activeSplitIndex) || 0)),
      workouts: sanitizeWorkouts(d.workouts),
      history: historySnap.docs.map((snap) => sanitizeSessionLog(snap.data() as Partial<SessionLog>)),
      prLog: prSnap.docs.map((snap) => sanitizePrMilestone(snap.data() as Partial<PrMilestone>)),
      settings: sanitizeSettings(d.settings),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }
}

export async function saveUserProfile(uid: string, state: WorkoutAppState): Promise<void> {
  const path = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), toProfilePayload(uid, state));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveSessionLog(uid: string, entry: SessionLog): Promise<void> {
  const path = `users/${uid}/history/${entry.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'history', entry.id), toSessionPayload(uid, entry));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteSessionLog(uid: string, sessionId: string): Promise<void> {
  const path = `users/${uid}/history/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'history', sessionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function savePrMilestone(uid: string, entry: PrMilestone): Promise<void> {
  const path = `users/${uid}/prLog/${entry.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'prLog', entry.id), toPrPayload(uid, entry));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePrMilestone(uid: string, prId: string): Promise<void> {
  const path = `users/${uid}/prLog/${prId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'prLog', prId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

async function commitInChunks(ops: Array<(batch: ReturnType<typeof writeBatch>) => void>): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK_SIZE)) {
      op(batch);
    }
    await batch.commit();
  }
}

export async function syncFullWorkoutState(
  uid: string,
  state: WorkoutAppState,
  options?: { pruneRemovedLogs?: boolean }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
      (batch) => batch.set(doc(db, 'users', uid), toProfilePayload(uid, state)),
    ];

    if (options?.pruneRemovedLogs) {
      const [existingHistory, existingPrs] = await Promise.all([
        getDocs(collection(db, 'users', uid, 'history')),
        getDocs(collection(db, 'users', uid, 'prLog')),
      ]);
      const keepHistory = new Set(state.history.map((h) => h.id));
      const keepPrs = new Set(state.prLog.map((p) => p.id));
      for (const snap of existingHistory.docs) {
        if (!keepHistory.has(snap.id)) {
          ops.push((batch) => batch.delete(snap.ref));
        }
      }
      for (const snap of existingPrs.docs) {
        if (!keepPrs.has(snap.id)) {
          ops.push((batch) => batch.delete(snap.ref));
        }
      }
    }

    for (const h of state.history) {
      ops.push((batch) =>
        batch.set(doc(db, 'users', uid, 'history', h.id), toSessionPayload(uid, h))
      );
    }
    for (const p of state.prLog) {
      ops.push((batch) =>
        batch.set(doc(db, 'users', uid, 'prLog', p.id), toPrPayload(uid, p))
      );
    }

    await commitInChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function clearCloudLogs(uid: string): Promise<void> {
  const path = `users/${uid}/history`;
  try {
    const [existingHistory, existingPrs] = await Promise.all([
      getDocs(collection(db, 'users', uid, 'history')),
      getDocs(collection(db, 'users', uid, 'prLog')),
    ]);
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const snap of existingHistory.docs) ops.push((batch) => batch.delete(snap.ref));
    for (const snap of existingPrs.docs) ops.push((batch) => batch.delete(snap.ref));
    await commitInChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: Omit<WorkoutAppState, 'history' | 'prLog'> | null) => void,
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
      if (d.schemaVersion !== 3) {
        onData(null);
        return;
      }
      onData({
        schemaVersion: 3,
        level: Math.max(1, Math.min(10000, Math.trunc(Number(d.level) || 1))),
        exp: Math.max(0, Math.min(99, Math.trunc(Number(d.exp) || 0))),
        activeSplitIndex: Math.max(0, Math.trunc(Number(d.activeSplitIndex) || 0)),
        workouts: sanitizeWorkouts(d.workouts),
        settings: sanitizeSettings(d.settings),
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

export function subscribeUserHistory(
  uid: string,
  onData: (history: SessionLog[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `users/${uid}/history`;
  return onSnapshot(
    query(collection(db, 'users', uid, 'history'), orderBy('completedAt', 'desc')),
    (snap) => {
      onData(snap.docs.map((d) => sanitizeSessionLog(d.data() as Partial<SessionLog>)));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeUserPrLog(
  uid: string,
  onData: (prLog: PrMilestone[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `users/${uid}/prLog`;
  return onSnapshot(
    query(collection(db, 'users', uid, 'prLog'), orderBy('recordedAt', 'desc')),
    (snap) => {
      onData(snap.docs.map((d) => sanitizePrMilestone(d.data() as Partial<PrMilestone>)));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}
