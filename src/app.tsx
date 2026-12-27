import type { User } from 'firebase/auth';
import { lazy, Suspense } from 'preact/compat';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { ConfirmDialog, ModalDialog } from './components/ConfirmDialog';
import { ExerciseCard } from './components/ExerciseCard';
import { PlateCalculatorModal } from './components/PlateCalculatorModal';
import { RestTimer } from './components/RestTimer';
import {
  cacheExerciseOffline,
  findBest3dMatch,
  loadCatalog3d,
  type CatalogExercise,
} from './data/catalog3d';
import {
  createDefaultState,
  EXP_PER_LEVEL,
  EXP_PER_SET,
  STARTER_TEMPLATES,
} from './data/defaults';
import {
  clearCloudLogs,
  deletePrMilestone,
  deleteSessionLog,
  fetchCloudWorkoutState,
  getStandaloneUrl,
  savePrMilestone,
  saveSessionLog,
  saveUserProfile,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  subscribeUserHistory,
  subscribeUserPrLog,
  subscribeUserProfile,
  syncFullWorkoutState,
} from './firebase';
import type { Sex } from './player';
import {
  applyExpDelta,
  clearLocalState,
  hasMeaningfulLocalProgress,
  loadState,
  makeId,
  mergeWorkoutStates,
  saveState,
} from './storage';
import type {
  AppSettings,
  Exercise,
  PrMilestone,
  SessionLog,
  SessionSummaryData,
  SyncConflictData,
  WorkoutAppState,
  WorkoutSplit,
} from './types';
import { playChime, triggerHaptic } from './utils/sound';
import { formatDuration, formatWeightLabel } from './utils/units';

const Exercise3DModal = lazy(() =>
  import('./components/Exercise3DModal').then((m) => ({ default: m.Exercise3DModal }))
);
const HistoryView = lazy(() =>
  import('./components/HistoryView').then((m) => ({ default: m.HistoryView }))
);
const Library3DView = lazy(() =>
  import('./components/Library3DView').then((m) => ({ default: m.Library3DView }))
);
const WorkoutEditor = lazy(() =>
  import('./components/WorkoutEditor').then((m) => ({ default: m.WorkoutEditor }))
);

type ActiveTab = 'workout' | 'library' | 'editor' | 'history';

const PREFERRED_SEX_STORAGE_KEY = 'workoutTracker.preferredSex';

function loadPreferredSex(): Sex {
  try {
    return localStorage.getItem(PREFERRED_SEX_STORAGE_KEY) === 'female' ? 'female' : 'male';
  } catch {
    return 'male';
  }
}

interface ToastState {
  id: number;
  message: string;
  undo?: () => void;
}

interface PersistedActiveSession {
  sessionStartedAt: number | null;
  sessionPrCount: number;
  sessionStartLevel: number;
}

const ACTIVE_SESSION_STORAGE_KEY = 'workoutTracker.activeSession';

function loadActiveSession(fallbackLevel: number): PersistedActiveSession {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) {
      return { sessionStartedAt: null, sessionPrCount: 0, sessionStartLevel: fallbackLevel };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedActiveSession>;
    const sessionStartedAt =
      typeof parsed.sessionStartedAt === 'number' &&
      Number.isFinite(parsed.sessionStartedAt) &&
      parsed.sessionStartedAt > 0
        ? parsed.sessionStartedAt
        : null;
    const sessionPrCount =
      typeof parsed.sessionPrCount === 'number' &&
      Number.isFinite(parsed.sessionPrCount) &&
      parsed.sessionPrCount >= 0
        ? Math.trunc(parsed.sessionPrCount)
        : 0;
    const sessionStartLevel =
      typeof parsed.sessionStartLevel === 'number' &&
      Number.isFinite(parsed.sessionStartLevel) &&
      parsed.sessionStartLevel >= 1
        ? Math.trunc(parsed.sessionStartLevel)
        : fallbackLevel;
    return { sessionStartedAt, sessionPrCount, sessionStartLevel };
  } catch {
    return { sessionStartedAt: null, sessionPrCount: 0, sessionStartLevel: fallbackLevel };
  }
}

function clearActiveSessionStorage() {
  try {
    localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function formatRelativeDay(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfThen = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfThen) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  const months = Math.floor(diffDays / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(diffDays / 365);
  return `${years}y ago`;
}

function formatSessionSummaryText(s: SessionSummaryData, level: number): string {
  const parts = [s.splitName, `${s.totalSetsCompleted}/${s.totalSetsTarget} sets`];
  if (s.durationSeconds > 0) parts.push(formatDuration(s.durationSeconds));
  if (s.prsHit > 0) parts.push(`${s.prsHit} PR${s.prsHit === 1 ? '' : 's'}`);
  parts.push(`+${s.expEarned} EXP`);
  parts.push(`Lv ${level}`);
  return parts.join(' · ');
}

export function App() {
  const [state, setState] = useState<WorkoutAppState>(() => loadState());
  const [activeTab, setActiveTab] = useState<ActiveTab>('workout');
  const [timerTrigger, setTimerTrigger] = useState({ key: 0, seconds: undefined as number | undefined, label: undefined as string | undefined });
  const [toast, setToast] = useState<ToastState | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const [showBrowserSignInLink, setShowBrowserSignInLink] = useState(false);
  const [syncConflict, setSyncConflict] = useState<SyncConflictData | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [confirmNewCycleOpen, setConfirmNewCycleOpen] = useState(false);
  const [confirmPartialLogOpen, setConfirmPartialLogOpen] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [sessionSummary, setSessionSummary] = useState<SessionSummaryData | null>(null);
  const [exerciseFilter, setExerciseFilter] = useState('');
  const [plateCalcTarget, setPlateCalcTarget] = useState<{
    splitIdx: number;
    exIdx: number;
    weightKg: number;
    name: string;
  } | null>(null);
  const [preferredSex, setPreferredSex] = useState<Sex>(() => loadPreferredSex());
  const [modal3dExercise, setModal3dExercise] = useState<CatalogExercise | null>(null);

  const initialActiveSessionRef = useRef<PersistedActiveSession | null>(null);
  if (initialActiveSessionRef.current === null) {
    initialActiveSessionRef.current = loadActiveSession(state.level);
  }
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(
    () => initialActiveSessionRef.current!.sessionStartedAt
  );
  const [sessionPrCount, setSessionPrCount] = useState(
    () => initialActiveSessionRef.current!.sessionPrCount
  );
  const [sessionStartLevel, setSessionStartLevel] = useState(
    () => initialActiveSessionRef.current!.sessionStartLevel
  );
  const [elapsedTick, setElapsedTick] = useState(0);

  const skipNextProfilePush = useRef(false);
  const pendingProfileSaveRef = useRef(false);
  const profileSaveTimerRef = useRef<number | null>(null);
  const inFlightSyncRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const userRef = useRef(user);
  userRef.current = user;
  const cloudReadyRef = useRef(cloudReady);
  cloudReadyRef.current = cloudReady;
  const syncStatusRef = useRef(syncStatus);
  syncStatusRef.current = syncStatus;
  const syncConflictRef = useRef(syncConflict);
  syncConflictRef.current = syncConflict;
  const toastSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  // Save state locally whenever it changes
  useEffect(() => {
    saveState(state);
  }, [state]);

  // Persist 3D avatar sex locally (kept out of state.settings for strict v3 firestore.rules)
  useEffect(() => {
    try {
      localStorage.setItem(PREFERRED_SEX_STORAGE_KEY, preferredSex);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [preferredSex]);

  // Persist active session metadata across reloads
  useEffect(() => {
    if (sessionStartedAt === null && sessionPrCount === 0) {
      clearActiveSessionStorage();
      return;
    }
    const payload: PersistedActiveSession = {
      sessionStartedAt,
      sessionPrCount,
      sessionStartLevel,
    };
    try {
      localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [sessionStartedAt, sessionPrCount, sessionStartLevel]);

  // Apply theme override on <html> and sync <meta name="theme-color">
  useEffect(() => {
    const root = document.documentElement;
    const theme = state.settings.theme;
    if (theme === 'system') {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = theme;
    }

    const head = document.head;
    if (!head) return;
    head.querySelectorAll('meta[name="theme-color"]').forEach((el) => el.remove());

    if (theme === 'system') {
      const lightMeta = document.createElement('meta');
      lightMeta.name = 'theme-color';
      lightMeta.content = '#f4f6f8';
      lightMeta.media = '(prefers-color-scheme: light)';

      const darkMeta = document.createElement('meta');
      darkMeta.name = 'theme-color';
      darkMeta.content = '#0f172a';
      darkMeta.media = '(prefers-color-scheme: dark)';

      head.append(lightMeta, darkMeta);
    } else {
      const meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.content = theme === 'dark' ? '#0f172a' : '#f4f6f8';
      head.append(meta);
    }
  }, [state.settings.theme]);

  const notify = useCallback((message: string, undo?: () => void) => {
    toastSeqRef.current += 1;
    const nextId = toastSeqRef.current;
    setToast({ id: nextId, message, undo });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((curr) => (curr && curr.id === nextId ? null : curr));
      toastTimerRef.current = null;
    }, undo ? 5500 : 3200);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const reconcileWithCloud = useCallback(
    async (uid: string, opts?: { showToast?: boolean }) => {
      if (inFlightSyncRef.current) return;
      inFlightSyncRef.current = true;
      setCloudReady(false);
      cloudReadyRef.current = false;
      setSyncStatus('syncing');
      syncStatusRef.current = 'syncing';

      try {
        const cloud = await fetchCloudWorkoutState(uid);
        if (userRef.current?.uid !== uid) return;
        const local = stateRef.current;

        if (!cloud) {
          await syncFullWorkoutState(uid, local);
          if (userRef.current?.uid !== uid) return;
          setCloudReady(true);
          cloudReadyRef.current = true;
          setSyncStatus('synced');
          syncStatusRef.current = 'synced';
          if (opts?.showToast) notify('Synced to cloud.');
          return;
        }

        const localHasData = hasMeaningfulLocalProgress(local);
        const cloudHasData = hasMeaningfulLocalProgress(cloud);
        const sameJson =
          JSON.stringify({ ...local, settings: { ...local.settings } }) ===
          JSON.stringify({ ...cloud, settings: { ...cloud.settings } });

        if (!localHasData || sameJson) {
          skipNextProfilePush.current = true;
          setState(cloud);
          setCloudReady(true);
          cloudReadyRef.current = true;
          setSyncStatus('synced');
          syncStatusRef.current = 'synced';
          if (opts?.showToast) notify('Synced to cloud.');
          return;
        }

        if (!cloudHasData) {
          await syncFullWorkoutState(uid, local);
          if (userRef.current?.uid !== uid) return;
          setCloudReady(true);
          cloudReadyRef.current = true;
          setSyncStatus('synced');
          syncStatusRef.current = 'synced';
          if (opts?.showToast) notify('Synced to cloud.');
          return;
        }

        setSyncConflict({ local, cloud });
        syncConflictRef.current = { local, cloud };
        setSyncStatus('local');
        syncStatusRef.current = 'local';
      } catch {
        if (userRef.current?.uid === uid) {
          setSyncStatus('error');
          syncStatusRef.current = 'error';
          if (opts?.showToast) notify('Sync failed — still saved locally.');
        }
      } finally {
        inFlightSyncRef.current = false;
      }
    },
    [notify]
  );

  const retrySync = useCallback(async () => {
    const activeUser = userRef.current;
    if (!activeUser) return;
    if (!cloudReadyRef.current) {
      if (syncConflictRef.current) return;
      await reconcileWithCloud(activeUser.uid, { showToast: true });
      return;
    }
    if (inFlightSyncRef.current) return;
    inFlightSyncRef.current = true;
    setSyncStatus('syncing');
    syncStatusRef.current = 'syncing';
    try {
      await syncFullWorkoutState(activeUser.uid, stateRef.current);
      if (userRef.current?.uid !== activeUser.uid) return;
      setCloudReady(true);
      cloudReadyRef.current = true;
      setSyncStatus('synced');
      syncStatusRef.current = 'synced';
      notify('Synced to cloud.');
    } catch {
      if (userRef.current?.uid === activeUser.uid) {
        setSyncStatus('error');
        syncStatusRef.current = 'error';
        notify('Sync failed — still saved locally.');
      }
    } finally {
      inFlightSyncRef.current = false;
    }
  }, [notify, reconcileWithCloud]);

  // Track online/offline status and auto-recover sync on reconnect
  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      if (
        userRef.current &&
        (syncStatusRef.current === 'error' || !cloudReadyRef.current)
      ) {
        void retrySync();
      }
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [retrySync]);

  // Optional Wake Lock during active workout tab
  useEffect(() => {
    if (!state.settings.keepAwake || activeTab !== 'workout') return;
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let sentinel: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    const requestLock = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        const acquired = await wl.request('screen');
        if (cancelled) {
          void acquired.release().catch(() => {});
        } else {
          sentinel = acquired;
        }
      } catch {
        // Ignore unsupported/blocked wake lock errors
      }
    };
    void requestLock();
    const onVis = () => {
      if (document.visibilityState === 'visible') void requestLock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, [state.settings.keepAwake, activeTab]);

  // Live session elapsed clock while a session is in progress
  useEffect(() => {
    if (!sessionStartedAt || activeTab !== 'workout') return;
    const id = window.setInterval(() => setElapsedTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [sessionStartedAt, activeTab]);

  // Auth listener
  useEffect(() => {
    const unsubAuth = subscribeAuth((nextUser) => {
      setAuthChecked(true);
      setUser(nextUser);
      userRef.current = nextUser;
      if (!nextUser) {
        pendingProfileSaveRef.current = false;
        inFlightSyncRef.current = false;
        if (profileSaveTimerRef.current !== null) {
          window.clearTimeout(profileSaveTimerRef.current);
          profileSaveTimerRef.current = null;
        }
        setCloudReady(false);
        cloudReadyRef.current = false;
        setSyncConflict(null);
        syncConflictRef.current = null;
        setSyncStatus('local');
        syncStatusRef.current = 'local';
      }
    });
    return unsubAuth;
  }, []);

  // Initial sign-in reconciliation (never silently overwrite local progress!)
  useEffect(() => {
    if (!user) return;
    void reconcileWithCloud(user.uid);
  }, [user, reconcileWithCloud]);

  // Real-time listeners after conflict resolution / cloudReady
  useEffect(() => {
    if (!user || !cloudReady) return;
    const unsubProfile = subscribeUserProfile(
      user.uid,
      (profile) => {
        if (!profile) return;
        skipNextProfilePush.current = true;
        setState((prev) => ({ ...prev, ...profile }));
        setSyncStatus('synced');
      },
      () => setSyncStatus('error')
    );
    const unsubHistory = subscribeUserHistory(
      user.uid,
      (history) => {
        setState((prev) => ({ ...prev, history }));
        setSyncStatus('synced');
      },
      () => setSyncStatus('error')
    );
    const unsubPrs = subscribeUserPrLog(
      user.uid,
      (prLog) => {
        setState((prev) => ({ ...prev, prLog }));
        setSyncStatus('synced');
      },
      () => setSyncStatus('error')
    );
    return () => {
      unsubProfile();
      unsubHistory();
      unsubPrs();
    };
  }, [user, cloudReady]);

  const flushPendingProfileSave = useCallback(() => {
    if (profileSaveTimerRef.current !== null) {
      window.clearTimeout(profileSaveTimerRef.current);
      profileSaveTimerRef.current = null;
    }
    const activeUser = userRef.current;
    if (!pendingProfileSaveRef.current || !activeUser || !cloudReadyRef.current) return;
    pendingProfileSaveRef.current = false;
    void saveUserProfile(activeUser.uid, stateRef.current)
      .then(() => setSyncStatus('synced'))
      .catch(() => setSyncStatus('error'));
  }, []);

  // Debounced profile/settings/workouts sync to users/{uid}
  useEffect(() => {
    if (!user || !cloudReady) return;
    if (skipNextProfilePush.current) {
      skipNextProfilePush.current = false;
      pendingProfileSaveRef.current = false;
      if (profileSaveTimerRef.current !== null) {
        window.clearTimeout(profileSaveTimerRef.current);
        profileSaveTimerRef.current = null;
      }
      return;
    }
    pendingProfileSaveRef.current = true;
    setSyncStatus('syncing');
    if (profileSaveTimerRef.current !== null) {
      window.clearTimeout(profileSaveTimerRef.current);
    }
    profileSaveTimerRef.current = window.setTimeout(() => {
      profileSaveTimerRef.current = null;
      if (!pendingProfileSaveRef.current) return;
      pendingProfileSaveRef.current = false;
      void saveUserProfile(user.uid, stateRef.current)
        .then(() => setSyncStatus('synced'))
        .catch(() => setSyncStatus('error'));
    }, 350);
    return () => {
      if (profileSaveTimerRef.current !== null) {
        window.clearTimeout(profileSaveTimerRef.current);
        profileSaveTimerRef.current = null;
      }
    };
  }, [state.level, state.exp, state.activeSplitIndex, state.workouts, state.settings, user, cloudReady]);

  // Flush pending debounced profile sync when tab hides or page unloads
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingProfileSave();
      }
    };
    const onPageHide = () => {
      flushPendingProfileSave();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [flushPendingProfileSave]);

  const resolveConflict = async (choice: 'merge' | 'cloud' | 'local') => {
    if (!user || !syncConflict || inFlightSyncRef.current) return;
    inFlightSyncRef.current = true;
    const { local, cloud } = syncConflict;
    setSyncConflict(null);
    syncConflictRef.current = null;
    setSyncStatus('syncing');
    syncStatusRef.current = 'syncing';
    const chosen =
      choice === 'merge' ? mergeWorkoutStates(local, cloud) : choice === 'cloud' ? cloud : local;
    skipNextProfilePush.current = true;
    setState(chosen);
    try {
      await syncFullWorkoutState(user.uid, chosen, { pruneRemovedLogs: choice !== 'merge' });
      setCloudReady(true);
      cloudReadyRef.current = true;
      setSyncStatus('synced');
      syncStatusRef.current = 'synced';
      notify(
        choice === 'merge'
          ? 'Merged local and cloud progress.'
          : choice === 'cloud'
            ? 'Loaded cloud workout data.'
            : 'Uploaded local workout data to cloud.'
      );
    } catch {
      setSyncStatus('error');
      syncStatusRef.current = 'error';
      notify('Could not sync right now — saved locally.');
    } finally {
      inFlightSyncRef.current = false;
    }
  };

  const handleSignIn = async () => {
    if (!online) {
      notify('You are offline — reconnect to sign in.');
      return;
    }
    if (window.self !== window.top) {
      setShowBrowserSignInLink(true);
    }
    try {
      await signInWithGoogle();
      setShowBrowserSignInLink(false);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowBrowserSignInLink(true);
      }
      notify('Could not complete Google Sign-In in this window.');
    }
  };

  const handleSignOut = async (clearDeviceData: boolean) => {
    setConfirmSignOutOpen(false);
    pendingProfileSaveRef.current = false;
    inFlightSyncRef.current = false;
    if (profileSaveTimerRef.current !== null) {
      window.clearTimeout(profileSaveTimerRef.current);
      profileSaveTimerRef.current = null;
    }
    await signOutUser();
    setCloudReady(false);
    cloudReadyRef.current = false;
    if (clearDeviceData) {
      const fresh = createDefaultState();
      clearLocalState();
      clearActiveSessionStorage();
      setState(fresh);
      setSessionStartedAt(null);
      setSessionPrCount(0);
      setSessionStartLevel(fresh.level);
      notify('Signed out and cleared local data.');
    } else {
      notify('Signed out. Data remains saved on this device.');
    }
  };

  const activeSplitIdx = Math.min(state.activeSplitIndex, Math.max(0, state.workouts.length - 1));
  const activeSplit = state.workouts[activeSplitIdx];

  useEffect(() => {
    setExerciseFilter('');
  }, [activeSplitIdx]);

  const activeSplitCompleted = activeSplit
    ? activeSplit.exercises.reduce((acc, ex) => acc + ex.completedSets, 0)
    : 0;
  const activeSplitTarget = activeSplit
    ? activeSplit.exercises.reduce((acc, ex) => acc + ex.sets, 0)
    : 0;
  const activeSplitDoneExercises = activeSplit
    ? activeSplit.exercises.filter((ex) => ex.completedSets >= ex.sets).length
    : 0;
  const firstIncompleteIdx = activeSplit
    ? activeSplit.exercises.findIndex((ex) => ex.completedSets < ex.sets)
    : -1;
  const normalizedFilter =
    activeSplit && activeSplit.exercises.length >= 6 ? exerciseFilter.trim().toLowerCase() : '';
  const visibleExercises = activeSplit
    ? activeSplit.exercises
        .map((ex, exIdx) => ({ ex, exIdx }))
        .filter(({ ex }) => {
          if (!normalizedFilter) return true;
          return (
            ex.name.toLowerCase().includes(normalizedFilter) ||
            (ex.notes?.toLowerCase().includes(normalizedFilter) ?? false)
          );
        })
    : [];
  const totalCompletedAllSplits = state.workouts.reduce(
    (sum, w) => sum + w.exercises.reduce((acc, ex) => acc + ex.completedSets, 0),
    0
  );

  const setExerciseCompletedSets = (
    exIdx: number,
    nextCount: number,
    triggerRest = false,
    splitIdx = activeSplitIdx
  ) => {
    const curr = stateRef.current;
    const split = curr.workouts[splitIdx];
    const ex = split?.exercises[exIdx];
    if (!split || !ex) return;

    const clamped = Math.max(0, Math.min(100, Math.trunc(nextCount)));
    const deltaSets = clamped - ex.completedSets;
    if (deltaSets === 0) return;

    const { level: nextLevel, exp: nextExp } = applyExpDelta(
      curr.level,
      curr.exp,
      deltaSets * EXP_PER_SET
    );
    const leveledUp = nextLevel > curr.level;

    setState((prev) => ({
      ...prev,
      level: nextLevel,
      exp: nextExp,
      workouts: prev.workouts.map((w, wIdx) =>
        wIdx !== splitIdx
          ? w
          : {
              ...w,
              exercises: w.exercises.map((item, i) =>
                i === exIdx ? { ...item, completedSets: clamped } : item
              ),
            }
      ),
    }));

    if (deltaSets > 0) {
      if (!sessionStartedAt) {
        setSessionStartedAt(Date.now());
        setSessionStartLevel(curr.level);
      }
      triggerHaptic(18);
      playChime(curr.settings.soundEnabled);
      if (triggerRest && curr.settings.autoStartTimer) {
        setTimerTrigger((prev) => ({
          key: prev.key + 1,
          seconds: ex.restSeconds,
          label: ex.name,
        }));
      }
      if (leveledUp) {
        notify(`Level Up! Reached Level ${nextLevel}`);
      }
    }
  };

  const handleUpdatePr = (exIdx: number, newPrKg: number) => {
    const curr = stateRef.current;
    const split = curr.workouts[activeSplitIdx];
    const ex = split?.exercises[exIdx];
    if (!split || !ex || ex.pr === newPrKg) return;

    const previousKg = ex.pr;
    const newEntry: PrMilestone | null =
      newPrKg > previousKg
        ? {
            id: makeId('pr'),
            exerciseName: ex.name,
            weightKg: newPrKg,
            previousKg,
            recordedAt: new Date().toISOString(),
          }
        : null;

    setState((prev) => ({
      ...prev,
      workouts: prev.workouts.map((w, wIdx) =>
        wIdx !== activeSplitIdx
          ? w
          : {
              ...w,
              exercises: w.exercises.map((item, i) =>
                i === exIdx ? { ...item, pr: newPrKg } : item
              ),
            }
      ),
      prLog: newEntry ? [newEntry, ...prev.prLog] : prev.prLog,
    }));

    if (newEntry) {
      if (!sessionStartedAt && sessionPrCount === 0) {
        setSessionStartLevel(curr.level);
      }
      setSessionPrCount((c) => c + 1);
      triggerHaptic([16, 30, 16]);
      notify(`New PR for ${ex.name}: ${formatWeightLabel(newPrKg, curr.settings.unit)}!`);
      if (user && cloudReady) {
        void savePrMilestone(user.uid, newEntry).catch(() => setSyncStatus('error'));
      }
    }
  };

  const handleUpdateWorkingWeight = (
    exIdx: number,
    weightKg: number | undefined,
    splitIdx = activeSplitIdx
  ) => {
    setState((prev) => ({
      ...prev,
      workouts: prev.workouts.map((w, wIdx) =>
        wIdx !== splitIdx
          ? w
          : {
              ...w,
              exercises: w.exercises.map((item, i) => {
                if (i !== exIdx) return item;
                if (weightKg === undefined) {
                  const { workingWeight: _removed, ...rest } = item;
                  return rest;
                }
                return { ...item, workingWeight: weightKg };
              }),
            }
      ),
    }));
  };

  const handleUpdateExerciseDetails = (
    exIdx: number,
    patch: Partial<Pick<Exercise, 'restSeconds' | 'notes'>>
  ) => {
    setState((prev) => ({
      ...prev,
      workouts: prev.workouts.map((w, wIdx) =>
        wIdx !== activeSplitIdx
          ? w
          : {
              ...w,
              exercises: w.exercises.map((item, i) =>
                i === exIdx ? { ...item, ...patch } : item
              ),
            }
      ),
    }));
  };

  const logSession = () => {
    const curr = stateRef.current;
    const split = curr.workouts[activeSplitIdx];
    if (!split) return;
    const totalCompleted = split.exercises.reduce((acc, ex) => acc + ex.completedSets, 0);
    if (totalCompleted === 0) {
      notify('Complete at least 1 set before logging a session.');
      return;
    }
    const totalTarget = split.exercises.reduce((acc, ex) => acc + ex.sets, 0);
    const expEarned = totalCompleted * EXP_PER_SET;
    const durationSeconds = sessionStartedAt
      ? Math.max(1, Math.round((Date.now() - sessionStartedAt) / 1000))
      : 0;
    const entry: SessionLog = {
      id: makeId('sess'),
      splitName: split.name,
      completedAt: new Date().toISOString(),
      totalSetsCompleted: totalCompleted,
      totalSetsTarget: totalTarget,
      expEarned,
      ...(durationSeconds > 0 ? { durationSeconds } : {}),
      ...(sessionPrCount > 0 ? { prsHit: sessionPrCount } : {}),
    };

    const prevWorkouts = curr.workouts;
    const prevStartedAt = sessionStartedAt;
    const prevPrCount = sessionPrCount;
    const prevStartLevel = sessionStartLevel;
    const nextSplitIndex =
      curr.workouts.length > 1 ? (activeSplitIdx + 1) % curr.workouts.length : null;

    setState((prev) => ({
      ...prev,
      history: [entry, ...prev.history],
      workouts: prev.workouts.map((w, idx) =>
        idx !== activeSplitIdx
          ? w
          : {
              ...w,
              exercises: w.exercises.map((ex) => ({ ...ex, completedSets: 0 })),
            }
      ),
    }));

    if (user && cloudReady) {
      void saveSessionLog(user.uid, entry).catch(() => setSyncStatus('error'));
    }

    const leveledUpTo = curr.level > sessionStartLevel ? curr.level : null;
    clearActiveSessionStorage();
    setSessionSummary({
      splitName: split.name,
      completedAt: entry.completedAt,
      totalSetsCompleted: totalCompleted,
      totalSetsTarget: totalTarget,
      expEarned,
      durationSeconds,
      prsHit: sessionPrCount,
      leveledUpTo,
      nextSplitIndex,
      nextSplitName: nextSplitIndex !== null ? curr.workouts[nextSplitIndex]?.name ?? null : null,
    });
    setSessionStartedAt(null);
    setSessionPrCount(0);
    setSessionStartLevel(curr.level);

    notify(`Logged ${split.name} (${totalCompleted} sets)`, () => {
      setState((prev) => ({
        ...prev,
        history: prev.history.filter((h) => h.id !== entry.id),
        workouts: prevWorkouts,
      }));
      setSessionStartedAt(prevStartedAt);
      setSessionPrCount(prevPrCount);
      setSessionStartLevel(prevStartLevel);
      if (user && cloudReady) {
        void deleteSessionLog(user.uid, entry.id).catch(() => setSyncStatus('error'));
      }
      setSessionSummary(null);
    });
  };

  const handleCopySummary = async (summary: SessionSummaryData) => {
    const text = formatSessionSummaryText(summary, state.level);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        notify('Summary copied to clipboard.');
      } else {
        notify('Clipboard not available on this browser.');
      }
    } catch {
      notify('Could not copy summary.');
    }
  };

  const handleShareSummary = async (summary: SessionSummaryData) => {
    const text = formatSessionSummaryText(summary, state.level);
    try {
      await navigator.share({ title: `${summary.splitName} Workout`, text });
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        notify('Could not share summary.');
      }
    }
  };

  const handleCompleteSessionClick = () => {
    if (!activeSplit) return;
    if (activeSplitCompleted === 0) {
      notify('Complete at least 1 set before logging a session.');
      return;
    }
    if (activeSplitCompleted < activeSplitTarget) {
      setConfirmPartialLogOpen(true);
      return;
    }
    logSession();
  };

  const handleNewCycle = () => {
    const prevWorkouts = stateRef.current.workouts;
    const prevStartedAt = sessionStartedAt;
    const prevPrCount = sessionPrCount;
    const prevStartLevel = sessionStartLevel;
    setState((prev) => ({
      ...prev,
      workouts: prev.workouts.map((w) => ({
        ...w,
        exercises: w.exercises.map((ex) => ({ ...ex, completedSets: 0 })),
      })),
    }));
    clearActiveSessionStorage();
    setSessionStartedAt(null);
    setSessionPrCount(0);
    setSessionStartLevel(stateRef.current.level);
    notify('Started new cycle — all sets reset.', () => {
      setState((prev) => ({ ...prev, workouts: prevWorkouts }));
      setSessionStartedAt(prevStartedAt);
      setSessionPrCount(prevPrCount);
      setSessionStartLevel(prevStartLevel);
    });
  };

  const handleUpdateWorkouts = (workouts: WorkoutSplit[], nextActiveIndex?: number) => {
    setState((prev) => ({
      ...prev,
      workouts,
      activeSplitIndex: nextActiveIndex !== undefined ? nextActiveIndex : prev.activeSplitIndex,
    }));
  };

  const handleUpdateSettings = (settings: AppSettings) => {
    setState((prev) => ({ ...prev, settings }));
  };

  const handleResetDefaults = () => {
    const prevWorkouts = stateRef.current.workouts;
    setState((prev) => {
      const fresh = createDefaultState();
      const prMap = new Map<string, number>();
      for (const w of prev.workouts) {
        for (const ex of w.exercises) {
          if (ex.pr > 0) prMap.set(ex.name.trim().toLowerCase(), ex.pr);
        }
      }
      const workouts = fresh.workouts.map((w) => ({
        ...w,
        exercises: w.exercises.map((ex) => ({
          ...ex,
          pr: prMap.get(ex.name.trim().toLowerCase()) ?? 0,
        })),
      }));
      return { ...prev, activeSplitIndex: 0, workouts };
    });
    notify('Splits reset to defaults (PRs preserved).', () => {
      setState((prev) => ({ ...prev, workouts: prevWorkouts }));
    });
  };

  const handleApplyTemplate = (key: keyof typeof STARTER_TEMPLATES, preservePrs = false) => {
    const template = STARTER_TEMPLATES[key];
    setState((prev) => {
      const nextWorkouts = template.workouts();
      let workouts = nextWorkouts;
      if (preservePrs) {
        const prMap = new Map<string, number>();
        for (const w of prev.workouts) {
          for (const ex of w.exercises) {
            if (ex.pr > 0) {
              const nameKey = ex.name.trim().toLowerCase();
              prMap.set(nameKey, Math.max(prMap.get(nameKey) ?? 0, ex.pr));
            }
          }
        }
        workouts = nextWorkouts.map((w) => ({
          ...w,
          exercises: w.exercises.map((ex) => ({
            ...ex,
            pr: prMap.get(ex.name.trim().toLowerCase()) ?? ex.pr,
          })),
        }));
      }
      return {
        ...prev,
        activeSplitIndex: 0,
        workouts,
        settings: { ...prev.settings, onboardingDone: true },
      };
    });
    notify(`Loaded template: ${template.label}${preservePrs ? ' (PRs preserved)' : ''}`);
  };

  const handleClearHistory = () => {
    const prevHistory = stateRef.current.history;
    const prevPrs = stateRef.current.prLog;
    setState((prev) => ({ ...prev, history: [], prLog: [] }));
    if (user && cloudReady) {
      void clearCloudLogs(user.uid).catch(() => setSyncStatus('error'));
    }
    notify('History cleared.', () => {
      setState((prev) => ({ ...prev, history: prevHistory, prLog: prevPrs }));
      if (user && cloudReady) {
        void syncFullWorkoutState(user.uid, {
          ...stateRef.current,
          history: prevHistory,
          prLog: prevPrs,
        }).catch(() => setSyncStatus('error'));
      }
    });
  };

  const handleDeleteSession = (sessionId: string) => {
    const removed = stateRef.current.history.find((h) => h.id === sessionId);
    if (!removed) return;
    setState((prev) => ({ ...prev, history: prev.history.filter((h) => h.id !== sessionId) }));
    if (user && cloudReady) {
      void deleteSessionLog(user.uid, sessionId).catch(() => setSyncStatus('error'));
    }
    notify(`Removed ${removed.splitName} log.`, () => {
      setState((prev) => ({
        ...prev,
        history: [removed, ...prev.history].sort((a, b) =>
          b.completedAt.localeCompare(a.completedAt)
        ),
      }));
      if (user && cloudReady) {
        void saveSessionLog(user.uid, removed).catch(() => setSyncStatus('error'));
      }
    });
  };

  const handleDeletePr = (prId: string) => {
    const removed = stateRef.current.prLog.find((p) => p.id === prId);
    if (!removed) return;
    setState((prev) => ({ ...prev, prLog: prev.prLog.filter((p) => p.id !== prId) }));
    if (user && cloudReady) {
      void deletePrMilestone(user.uid, prId).catch(() => setSyncStatus('error'));
    }
    notify(`Removed ${removed.exerciseName} PR milestone.`, () => {
      setState((prev) => ({
        ...prev,
        prLog: [removed, ...prev.prLog].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
      }));
      if (user && cloudReady) {
        void savePrMilestone(user.uid, removed).catch(() => setSyncStatus('error'));
      }
    });
  };

  const handleRepeatSplit = (splitName: string) => {
    const idx = state.workouts.findIndex(
      (w) => w.name.trim().toLowerCase() === splitName.trim().toLowerCase()
    );
    if (idx >= 0) {
      setState((prev) => ({ ...prev, activeSplitIndex: idx }));
      setActiveTab('workout');
      notify(`Switched to ${state.workouts[idx].name}`);
    } else {
      notify(`Split "${splitName}" no longer exists.`);
    }
  };

  const handleViewExercise3d = async (ex: Exercise) => {
    try {
      const catalog = await loadCatalog3d();
      const match =
        (ex.exercise3dId ? catalog.find((c) => c.id === ex.exercise3dId) : null) ??
        findBest3dMatch(ex.name, catalog);
      if (match) {
        setModal3dExercise(match);
      } else {
        notify(`No 3D match found for "${ex.name}". Pick one in Editor or 3D Guide.`);
      }
    } catch {
      notify('Could not load 3D exercise catalog.');
    }
  };

  const handleAddExerciseFrom3d = (item: CatalogExercise) => {
    if (!activeSplit) return;
    const n = item.name.toLowerCase();
    const primary = (item.muscles[0]?.name ?? '').toLowerCase();
    const iconId =
      n.includes('treadmill') || n.includes('run') || n.includes('cardio')
        ? 'cardio_2'
        : n.includes('cable') || n.includes('pulldown') || n.includes('pushdown')
          ? 'cable_3'
          : primary.includes('quad') || primary.includes('glute') || primary.includes('hamstring')
            ? 'leg_1'
            : primary.includes('bicep') || n.includes('curl')
              ? 'hand'
              : 'chest_1';

    setState((prev) => ({
      ...prev,
      workouts: prev.workouts.map((w, idx) =>
        idx !== activeSplitIdx
          ? w
          : {
              ...w,
              exercises: [
                ...w.exercises,
                {
                  id: makeId('ex'),
                  name: item.name,
                  sets: 3,
                  reps: 10,
                  completedSets: 0,
                  pr: 0,
                  iconId,
                  exercise3dId: item.id,
                },
              ],
            }
      ),
    }));
    if (online) {
      void cacheExerciseOffline(item.id, preferredSex).catch(() => {});
    }
    notify(`Added "${item.name}" to ${activeSplit.name}`);
  };

  const handleWorkoutTabKeyDown = (e: KeyboardEvent, idx: number) => {
    const count = state.workouts.length;
    if (count === 0) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % count;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + count) % count;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = count - 1;
    if (next >= 0) {
      e.preventDefault();
      setState((prev) => ({ ...prev, activeSplitIndex: next }));
      const btn = document.getElementById(`split-tab-${state.workouts[next].id}`);
      btn?.focus();
      btn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const expPercent = Math.min(100, Math.round((state.exp / EXP_PER_LEVEL) * 100));
  const splitPercent =
    activeSplitTarget > 0 ? Math.min(100, Math.round((activeSplitCompleted / activeSplitTarget) * 100)) : 0;
  void elapsedTick;
  const elapsedSeconds = sessionStartedAt
    ? Math.max(0, Math.floor((Date.now() - sessionStartedAt) / 1000))
    : 0;
  const lastSplitSession = activeSplit
    ? state.history
        .filter((h) => h.splitName.trim().toLowerCase() === activeSplit.name.trim().toLowerCase())
        .reduce<SessionLog | null>(
          (latest, entry) => (!latest || entry.completedAt > latest.completedAt ? entry : latest),
          null
        )
    : null;
  const lastSessionWhen = lastSplitSession ? formatRelativeDay(lastSplitSession.completedAt) : '';
  const lastSessionHint = lastSplitSession
    ? `Last: ${lastSplitSession.totalSetsCompleted}/${lastSplitSession.totalSetsTarget} sets${lastSessionWhen ? ` · ${lastSessionWhen}` : ''}`
    : '';
  const syncLabel = !online
    ? 'Offline (Saved Locally)'
    : !authChecked
      ? 'Checking sync...'
      : user
        ? syncStatus === 'synced'
          ? `Synced · ${user.email?.split('@')[0] ?? 'Cloud'}`
          : syncStatus === 'syncing'
            ? 'Syncing...'
            : syncStatus === 'error'
              ? 'Sync Error'
              : 'Connecting...'
        : 'Local Only';

  return (
    <div class="app-shell">
      <header class="app-header">
        <div class="header-top">
          <div class="brand">
            <img src="./icon512_rounded.png" alt="" class="brand-logo" width="30" height="30" />
            <div class="brand-stack">
              <h1>Workout Tracker</h1>
              <div class="sync-inline">
                <span class={`sync-dot sync-dot-${!online ? 'offline' : syncStatus}`} aria-hidden="true" />
                <span class={`sync-pill sync-${!online ? 'error' : syncStatus}`}>{syncLabel}</span>
                {online && user && syncStatus === 'error' && (
                  <button type="button" class="link-btn" onClick={() => void retrySync()}>
                    Retry
                  </button>
                )}
                {showBrowserSignInLink && !user && (
                  <a
                    href={getStandaloneUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="sync-link"
                  >
                    Open in Browser
                  </a>
                )}
              </div>
            </div>
          </div>

          <div class="header-actions">
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              onClick={() =>
                handleUpdateSettings({
                  ...state.settings,
                  soundEnabled: !state.settings.soundEnabled,
                })
              }
              aria-pressed={state.settings.soundEnabled}
              aria-label={state.settings.soundEnabled ? 'Mute sound' : 'Enable sound'}
            >
              {state.settings.soundEnabled ? 'Sound' : 'Muted'}
            </button>
            {!authChecked ? (
              <button
                type="button"
                class="btn btn-sm btn-ghost"
                disabled
                aria-busy="true"
              >
                Sign In
              </button>
            ) : user ? (
              <button
                type="button"
                class="btn btn-sm btn-secondary"
                onClick={() => setConfirmSignOutOpen(true)}
              >
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                class="btn btn-sm btn-primary"
                onClick={() => void handleSignIn()}
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        <div class="xp-bar-container" aria-label={`Level ${state.level}, ${state.exp} of ${EXP_PER_LEVEL} EXP`}>
          <div class="xp-meta">
            <span class="xp-level">Lv {state.level}</span>
            <span class="xp-numbers">{state.exp}/{EXP_PER_LEVEL} EXP</span>
          </div>
          <div class="xp-track" aria-hidden="true">
            <div class="xp-fill" style={{ width: `${expPercent}%` }} />
          </div>
        </div>

        <nav class="main-nav" aria-label="Primary sections">
          <button
            type="button"
            class={`nav-tab ${activeTab === 'workout' ? 'nav-tab-active' : ''}`}
            aria-current={activeTab === 'workout' ? 'page' : undefined}
            onClick={() => setActiveTab('workout')}
          >
            Workout
            {activeSplitTarget > 0 && activeSplitCompleted > 0 && (
              <span class="nav-badge">{activeSplitCompleted}/{activeSplitTarget}</span>
            )}
          </button>
          <button
            type="button"
            class={`nav-tab ${activeTab === 'library' ? 'nav-tab-active' : ''}`}
            aria-current={activeTab === 'library' ? 'page' : undefined}
            onClick={() => setActiveTab('library')}
          >
            3D Guide
          </button>
          <button
            type="button"
            class={`nav-tab ${activeTab === 'editor' ? 'nav-tab-active' : ''}`}
            aria-current={activeTab === 'editor' ? 'page' : undefined}
            onClick={() => setActiveTab('editor')}
          >
            Editor
          </button>
          <button
            type="button"
            class={`nav-tab ${activeTab === 'history' ? 'nav-tab-active' : ''}`}
            aria-current={activeTab === 'history' ? 'page' : undefined}
            onClick={() => setActiveTab('history')}
          >
            History
            {state.history.length > 0 && (
              <span class="nav-badge">{state.history.length}</span>
            )}
          </button>
        </nav>
      </header>

      <main class="app-main">
        {activeTab === 'workout' && (
          <>
            {!state.settings.onboardingDone && state.history.length === 0 && (
              <section class="panel onboarding-card" aria-labelledby="onboarding-heading">
                <div class="panel-header-row">
                  <h2 id="onboarding-heading" class="panel-title">Choose a starter split</h2>
                  <button
                    type="button"
                    class="btn btn-sm btn-ghost"
                    onClick={() =>
                      handleUpdateSettings({ ...state.settings, onboardingDone: true })
                    }
                  >
                    Dismiss
                  </button>
                </div>
                <div class="template-grid">
                  {(Object.keys(STARTER_TEMPLATES) as Array<keyof typeof STARTER_TEMPLATES>).map(
                    (key) => (
                      <button
                        key={key}
                        type="button"
                        class="template-btn"
                        onClick={() => handleApplyTemplate(key)}
                      >
                        <strong>{STARTER_TEMPLATES[key].label}</strong>
                        <span>{STARTER_TEMPLATES[key].description}</span>
                      </button>
                    )
                  )}
                </div>
              </section>
            )}

            <div class="split-tabs scroller-fade" role="tablist" aria-label="Workout splits">
              {state.workouts.map((split, idx) => {
                const done = split.exercises.reduce((a, ex) => a + ex.completedSets, 0);
                const target = split.exercises.reduce((a, ex) => a + ex.sets, 0);
                return (
                  <button
                    key={split.id}
                    id={`split-tab-${split.id}`}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeSplitIdx}
                    tabIndex={idx === activeSplitIdx ? 0 : -1}
                    class={`chip ${idx === activeSplitIdx ? 'chip-active' : ''}`}
                    onClick={(e) => {
                      setState((prev) => ({ ...prev, activeSplitIndex: idx }));
                      (e.currentTarget as HTMLButtonElement).scrollIntoView({
                        block: 'nearest',
                        inline: 'nearest',
                      });
                    }}
                    onKeyDown={(e) => handleWorkoutTabKeyDown(e, idx)}
                  >
                    {split.name}
                    {done > 0 && target > 0 && (
                      <span class="chip-count">{done}/{target}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {activeSplit && activeSplitTarget > 0 && (
              <div class="session-progress-card">
                <div class="session-progress-top">
                  <span class="session-progress-text">
                    <strong>{activeSplitCompleted}/{activeSplitTarget}</strong> sets · {activeSplitDoneExercises}/{activeSplit.exercises.length} exercises
                    {elapsedSeconds > 0 ? ` · ${formatDuration(elapsedSeconds)}` : ''}
                  </span>
                  {(elapsedSeconds > 4 * 3600 || activeSplitDoneExercises > 0) && (
                    <div class="session-progress-actions">
                      {elapsedSeconds > 4 * 3600 && (
                        <button
                          type="button"
                          class="link-btn"
                          onClick={() => {
                            const now = Date.now();
                            setSessionStartedAt(now);
                            setElapsedTick((t) => t + 1);
                          }}
                        >
                          Reset timer
                        </button>
                      )}
                      {activeSplitDoneExercises > 0 && (
                        <button
                          type="button"
                          class="link-btn"
                          onClick={() =>
                            handleUpdateSettings({
                              ...state.settings,
                              collapseCompleted: !state.settings.collapseCompleted,
                            })
                          }
                        >
                          {state.settings.collapseCompleted ? 'Expand done' : 'Collapse done'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {lastSessionHint && <span class="log-meta">{lastSessionHint}</span>}
                <div class="xp-track" aria-hidden="true">
                  <div class="xp-fill" style={{ width: `${splitPercent}%` }} />
                </div>
              </div>
            )}
            {activeSplit && activeSplit.exercises.length >= 6 && (
              <input
                type="search"
                class="text-input compact-input"
                placeholder="Filter exercises..."
                aria-label="Filter exercises"
                value={exerciseFilter}
                onInput={(e) => setExerciseFilter((e.target as HTMLInputElement).value)}
              />
            )}
          </>
        )}

        <RestTimer
          defaultSeconds={state.settings.defaultRestSeconds}
          triggerKey={timerTrigger.key}
          triggerSeconds={timerTrigger.seconds}
          triggerLabel={timerTrigger.label}
          autoStart={state.settings.autoStartTimer}
          hidden={activeTab !== 'workout'}
          onReturnToWorkout={() => setActiveTab('workout')}
          onFinished={() => {
            triggerHaptic([120, 80, 120]);
            playChime(state.settings.soundEnabled);
          }}
        />

        {activeTab === 'workout' && (
          <>
            <div
              role="tabpanel"
              aria-labelledby={activeSplit ? `split-tab-${activeSplit.id}` : undefined}
            >
              {activeSplit && activeSplit.exercises.length > 0 ? (
                visibleExercises.length > 0 ? (
                  <div class="exercise-list">
                    {visibleExercises.map(({ ex, exIdx }) => (
                      <ExerciseCard
                        key={ex.id}
                        exercise={ex}
                        unit={state.settings.unit}
                        weightStep={state.settings.weightStep}
                        defaultRestSeconds={state.settings.defaultRestSeconds}
                        isNextUp={exIdx === firstIncompleteIdx && activeSplitCompleted > 0}
                        collapseWhenDone={state.settings.collapseCompleted}
                        onIncrementSet={() =>
                          setExerciseCompletedSets(exIdx, ex.completedSets + 1, true)
                        }
                        onDecrementSet={() =>
                          setExerciseCompletedSets(exIdx, ex.completedSets - 1, false)
                        }
                        onSetCompletedCount={(count) => {
                          const prevCount = ex.completedSets;
                          const targetSplitIdx = activeSplitIdx;
                          setExerciseCompletedSets(exIdx, count, count > prevCount, targetSplitIdx);
                          if (count === 0 && prevCount > 0) {
                            notify(`Reset ${ex.name} sets.`, () => {
                              setExerciseCompletedSets(exIdx, prevCount, false, targetSplitIdx);
                            });
                          }
                        }}
                        onUpdatePr={(newPr) => handleUpdatePr(exIdx, newPr)}
                        onUpdateWorkingWeight={(kg) => handleUpdateWorkingWeight(exIdx, kg)}
                        onUpdateDetails={(patch) => handleUpdateExerciseDetails(exIdx, patch)}
                        onStartRest={(seconds, label) => {
                          setTimerTrigger((prev) => ({ key: prev.key + 1, seconds, label }));
                        }}
                        onOpenPlateCalculator={(weightKg, name) =>
                          setPlateCalcTarget({ splitIdx: activeSplitIdx, exIdx, weightKg, name })
                        }
                        onView3d={(item) => void handleViewExercise3d(item)}
                      />
                    ))}
                  </div>
                ) : (
                  <div class="empty-state">
                    <p style={{ margin: '0 0 0.75rem' }}>
                      No exercises match &ldquo;{exerciseFilter.trim()}&rdquo;.
                    </p>
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      onClick={() => setExerciseFilter('')}
                    >
                      Clear Filter
                    </button>
                  </div>
                )
              ) : (
                <div class="empty-state">
                  <p style={{ margin: '0 0 0.75rem' }}>
                    No exercises in this split yet. Switch to the <strong>Editor</strong> or <strong>3D Guide</strong> tab to add exercises.
                  </p>
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    onClick={() => setActiveTab('editor')}
                  >
                    Open Editor
                  </button>
                </div>
              )}
            </div>

            <div class="session-footer">
              <button
                type="button"
                class="btn btn-primary btn-block"
                disabled={activeSplitCompleted === 0}
                onClick={handleCompleteSessionClick}
              >
                {activeSplit && activeSplitCompleted > 0
                  ? `Complete ${activeSplit.name} (${activeSplitCompleted}/${activeSplitTarget} sets)`
                  : 'Complete & Log Session'}
              </button>
              <button
                type="button"
                class="btn btn-danger-soft btn-block"
                disabled={totalCompletedAllSplits === 0}
                onClick={() => setConfirmNewCycleOpen(true)}
              >
                Reset All Sets (New Cycle)
              </button>
            </div>
          </>
        )}

        {activeTab === 'library' && (
          <Suspense fallback={<p class="empty-state">Loading…</p>}>
            <Library3DView
              activeSplit={activeSplit}
              sex={preferredSex}
              onChangeSex={setPreferredSex}
              onOpen3d={(ex) => setModal3dExercise(ex)}
              onAddExerciseToSplit={handleAddExerciseFrom3d}
              onNotify={notify}
            />
          </Suspense>
        )}

        {activeTab === 'editor' && (
          <Suspense fallback={<p class="empty-state">Loading…</p>}>
            <WorkoutEditor
              state={state}
              preferredSex={preferredSex}
              onUpdateWorkouts={handleUpdateWorkouts}
              onUpdateSettings={handleUpdateSettings}
              onImportState={(next) => {
                setState(next);
                if (user && cloudReady) {
                  void syncFullWorkoutState(user.uid, next, { pruneRemovedLogs: true }).catch(() =>
                    setSyncStatus('error')
                  );
                }
              }}
              onResetDefaults={handleResetDefaults}
              onApplyTemplate={handleApplyTemplate}
              onJumpToSplit={(idx) => {
                setState((prev) => ({ ...prev, activeSplitIndex: idx }));
                setActiveTab('workout');
              }}
              onNotify={notify}
              onPreview3d={(ex) => setModal3dExercise(ex)}
            />
          </Suspense>
        )}

        {activeTab === 'history' && (
          <Suspense fallback={<p class="empty-state">Loading…</p>}>
            <HistoryView
              history={state.history}
              prLog={state.prLog}
              unit={state.settings.unit}
              onClearHistory={handleClearHistory}
              onDeleteSession={handleDeleteSession}
              onDeletePr={handleDeletePr}
              onRepeatSplit={handleRepeatSplit}
            />
          </Suspense>
        )}
      </main>

      <div class="toast-region" role="status" aria-live="polite" aria-atomic="true">
        {toast && (
          <div class="toast">
            <span class="toast-msg">{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                class="toast-undo-btn"
                onClick={() => {
                  const fn = toast.undo;
                  dismissToast();
                  fn?.();
                }}
              >
                Undo
              </button>
            )}
            <button
              type="button"
              class="toast-close-btn"
              aria-label="Dismiss notification"
              onClick={dismissToast}
            >
              ✕
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmNewCycleOpen}
        title="Reset all sets across every split?"
        message="This resets completed sets to 0 across all splits without logging a session. Your PRs, EXP, and History are kept. You can undo right after."
        confirmLabel="Reset All Sets"
        destructive
        onConfirm={() => {
          setConfirmNewCycleOpen(false);
          handleNewCycle();
        }}
        onCancel={() => setConfirmNewCycleOpen(false)}
      />

      <ConfirmDialog
        open={confirmPartialLogOpen}
        title="Log partial session?"
        message={`You completed ${activeSplitCompleted} of ${activeSplitTarget} target sets in ${activeSplit?.name ?? 'this split'}. Log it anyway?`}
        confirmLabel="Log Session"
        onConfirm={() => {
          setConfirmPartialLogOpen(false);
          logSession();
        }}
        onCancel={() => setConfirmPartialLogOpen(false)}
      />

      <ModalDialog
        open={confirmSignOutOpen}
        title="Sign out?"
        onClose={() => setConfirmSignOutOpen(false)}
      >
        <p class="dialog-message">
          Choose whether to keep your synced workouts on this device or clear them (recommended on shared devices).
        </p>
        <div class="dialog-stack-actions">
          <button
            type="button"
            class="btn btn-primary btn-block"
            onClick={() => void handleSignOut(false)}
          >
            Sign Out (Keep Local Copy)
          </button>
          <button
            type="button"
            class="btn btn-danger-soft btn-block"
            onClick={() => void handleSignOut(true)}
          >
            Sign Out &amp; Clear Device Data
          </button>
          <button
            type="button"
            class="btn btn-secondary btn-block"
            onClick={() => setConfirmSignOutOpen(false)}
          >
            Cancel
          </button>
        </div>
      </ModalDialog>

      <ModalDialog
        open={syncConflict !== null}
        title="Local & cloud data differ"
        preventDismiss
        onClose={() => {
          // Require explicit user choice; do not silently merge on dismiss
        }}
      >
        {syncConflict && (
          <>
            <p class="dialog-message">
              Both this device and your Google account have workout progress. How should we sync?
            </p>
            <div class="conflict-summary">
              <div>
                <strong>This device:</strong> Lv {syncConflict.local.level} · {syncConflict.local.history.length} sessions · {syncConflict.local.prLog.length} PRs
              </div>
              <div>
                <strong>Cloud:</strong> Lv {syncConflict.cloud.level} · {syncConflict.cloud.history.length} sessions · {syncConflict.cloud.prLog.length} PRs
              </div>
            </div>
            <div class="dialog-stack-actions">
              <button
                type="button"
                class="btn btn-primary btn-block"
                onClick={() => void resolveConflict('merge')}
              >
                Merge Both (Recommended)
              </button>
              <button
                type="button"
                class="btn btn-secondary btn-block"
                onClick={() => void resolveConflict('cloud')}
              >
                Use Cloud Data
              </button>
              <button
                type="button"
                class="btn btn-danger-soft btn-block"
                onClick={() => void resolveConflict('local')}
              >
                Keep Local &amp; Replace Cloud
              </button>
            </div>
          </>
        )}
      </ModalDialog>

      <ModalDialog
        open={sessionSummary !== null}
        title="Session logged!"
        onClose={() => setSessionSummary(null)}
      >
        {sessionSummary && (
          <>
            {sessionSummary.leveledUpTo !== null && (
              <div class="leveled-up-banner">
                Level Up! Lv {sessionSummary.leveledUpTo}!
              </div>
            )}
            <div class="summary-grid">
              <div class="stat-card">
                <span class="stat-value">
                  {sessionSummary.totalSetsCompleted}/{sessionSummary.totalSetsTarget}
                </span>
                <span class="stat-label">Sets</span>
              </div>
              <div class="stat-card">
                <span class="stat-value">+{sessionSummary.expEarned}</span>
                <span class="stat-label">EXP</span>
              </div>
              <div class="stat-card">
                <span class="stat-value">
                  {sessionSummary.durationSeconds > 0
                    ? formatDuration(sessionSummary.durationSeconds)
                    : '—'}
                </span>
                <span class="stat-label">Duration</span>
              </div>
              <div class="stat-card">
                <span class="stat-value">{sessionSummary.prsHit}</span>
                <span class="stat-label">New PRs</span>
              </div>
            </div>
            <div class="dialog-stack-actions">
              {sessionSummary.nextSplitIndex !== null && sessionSummary.nextSplitName && (
                <button
                  type="button"
                  class="btn btn-primary btn-block"
                  onClick={() => {
                    const nextIdx = sessionSummary.nextSplitIndex!;
                    setState((prev) => ({ ...prev, activeSplitIndex: nextIdx }));
                    setSessionSummary(null);
                  }}
                >
                  Next Up: {sessionSummary.nextSplitName}
                </button>
              )}
              <button
                type="button"
                class="btn btn-secondary btn-block"
                onClick={() => void handleCopySummary(sessionSummary)}
              >
                Copy Summary
              </button>
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  class="btn btn-secondary btn-block"
                  onClick={() => void handleShareSummary(sessionSummary)}
                >
                  Share
                </button>
              )}
              <button
                type="button"
                class="btn btn-secondary btn-block"
                onClick={() => setSessionSummary(null)}
              >
                Done
              </button>
            </div>
          </>
        )}
      </ModalDialog>

      <PlateCalculatorModal
        open={plateCalcTarget !== null}
        initialWeightKg={plateCalcTarget?.weightKg ?? 0}
        exerciseName={plateCalcTarget?.name ?? ''}
        unit={state.settings.unit}
        onClose={() => setPlateCalcTarget(null)}
        onApplyWeight={(weightKg) => {
          if (!plateCalcTarget) return;
          const { splitIdx, exIdx, name } = plateCalcTarget;
          const curr = stateRef.current;
          const ex = curr.workouts[splitIdx]?.exercises[exIdx];
          if (!ex) return;
          const prevWeight = ex.workingWeight;
          handleUpdateWorkingWeight(exIdx, weightKg, splitIdx);
          setPlateCalcTarget(null);
          notify(`Updated ${name} to ${formatWeightLabel(weightKg, curr.settings.unit)}.`, () => {
            handleUpdateWorkingWeight(exIdx, prevWeight, splitIdx);
          });
        }}
      />

      {modal3dExercise !== null && (
        <Suspense fallback={null}>
          <Exercise3DModal
            exercise={modal3dExercise}
            sex={preferredSex}
            onChangeSex={setPreferredSex}
            onClose={() => setModal3dExercise(null)}
            onCached={() => notify('Exercise cached for offline viewing!')}
          />
        </Suspense>
      )}
    </div>
  );
}
