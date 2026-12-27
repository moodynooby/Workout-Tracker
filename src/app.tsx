import type { User } from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { ExerciseCard } from './components/ExerciseCard';
import { HistoryView } from './components/HistoryView';
import { RestTimer } from './components/RestTimer';
import { WorkoutEditor } from './components/WorkoutEditor';
import { createDefaultState, EXP_PER_LEVEL, EXP_PER_SET } from './data/defaults';
import {
  getStandaloneUrl,
  saveUserWorkoutState,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  subscribeUserWorkoutState,
} from './firebase';
import { loadState, saveState } from './storage';
import type { AppSettings, WorkoutAppState, WorkoutSplit } from './types';
import { playChime } from './utils/sound';

type ActiveTab = 'workout' | 'editor' | 'history';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

export function App() {
  const [state, setState] = useState<WorkoutAppState>(() => loadState());
  const [activeTab, setActiveTab] = useState<ActiveTab>('workout');
  const [timerTrigger, setTimerTrigger] = useState(0);
  const [toast, setToast] = useState<string>('');
  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const [showBrowserSignInLink, setShowBrowserSignInLink] = useState(false);
  const skipNextCloudPush = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    const unsubAuth = subscribeAuth((nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setSyncStatus('local');
      }
    });
    return unsubAuth;
  }, []);

  useEffect(() => {
    if (!user) return;
    setSyncStatus('syncing');
    const unsub = subscribeUserWorkoutState(
      user.uid,
      (cloudState) => {
        if (!cloudState) {
          void saveUserWorkoutState(user.uid, stateRef.current)
            .then(() => setSyncStatus('synced'))
            .catch(() => setSyncStatus('error'));
          return;
        }
        skipNextCloudPush.current = true;
        setState(cloudState);
        setSyncStatus('synced');
      },
      () => {
        setSyncStatus('error');
      }
    );
    return unsub;
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (skipNextCloudPush.current) {
      skipNextCloudPush.current = false;
      return;
    }
    setSyncStatus('syncing');
    const timer = window.setTimeout(() => {
      void saveUserWorkoutState(user.uid, state)
        .then(() => setSyncStatus('synced'))
        .catch(() => setSyncStatus('error'));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [state, user]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  const handleSignIn = async () => {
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

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const activeSplitIdx = Math.min(state.activeSplitIndex, Math.max(0, state.workouts.length - 1));
  const activeSplit = state.workouts[activeSplitIdx];

  const handleIncrementSet = (exIdx: number) => {
    setState((prev) => {
      const split = prev.workouts[activeSplitIdx];
      if (!split) return prev;
      const ex = split.exercises[exIdx];
      if (!ex) return prev;

      const totalExp = prev.exp + EXP_PER_SET;
      const levelUps = Math.floor(totalExp / EXP_PER_LEVEL);
      const nextExp = totalExp % EXP_PER_LEVEL;
      const nextLevel = prev.level + levelUps;

      if (levelUps > 0) {
        notify(`Level Up! Reached Level ${nextLevel}`);
      }

      const workouts = prev.workouts.map((w, wIdx) =>
        wIdx !== activeSplitIdx
          ? w
          : {
              ...w,
              exercises: w.exercises.map((item, i) =>
                i === exIdx ? { ...item, completedSets: item.completedSets + 1 } : item
              ),
            }
      );

      return {
        ...prev,
        level: nextLevel,
        exp: nextExp,
        workouts,
      };
    });

    playChime(state.settings.soundEnabled);
    if (state.settings.autoStartTimer) {
      setTimerTrigger((k) => k + 1);
    }
  };

  const handleDecrementSet = (exIdx: number) => {
    setState((prev) => {
      const split = prev.workouts[activeSplitIdx];
      if (!split) return prev;
      const ex = split.exercises[exIdx];
      if (!ex || ex.completedSets <= 0) return prev;

      const workouts = prev.workouts.map((w, wIdx) =>
        wIdx !== activeSplitIdx
          ? w
          : {
              ...w,
              exercises: w.exercises.map((item, i) =>
                i === exIdx ? { ...item, completedSets: item.completedSets - 1 } : item
              ),
            }
      );

      return { ...prev, workouts };
    });
  };

  const handleUpdatePr = (exIdx: number, newPr: number) => {
    setState((prev) => {
      const split = prev.workouts[activeSplitIdx];
      if (!split) return prev;
      const ex = split.exercises[exIdx];
      if (!ex || ex.pr === newPr) return prev;

      const previousKg = ex.pr;
      const workouts = prev.workouts.map((w, wIdx) =>
        wIdx !== activeSplitIdx
          ? w
          : {
              ...w,
              exercises: w.exercises.map((item, i) =>
                i === exIdx ? { ...item, pr: newPr } : item
              ),
            }
      );

      const prLog =
        newPr > previousKg
          ? [
              {
                id: makeId('pr'),
                exerciseName: ex.name,
                weightKg: newPr,
                previousKg,
                recordedAt: new Date().toISOString(),
              },
              ...prev.prLog,
            ].slice(0, 100)
          : prev.prLog;

      if (newPr > previousKg) {
        notify(`New PR for ${ex.name}: ${newPr} KG!`);
      }

      return { ...prev, workouts, prLog };
    });
  };

  const handleCompleteSession = () => {
    if (!activeSplit) return;
    const totalCompleted = activeSplit.exercises.reduce((acc, ex) => acc + ex.completedSets, 0);
    if (totalCompleted === 0) {
      notify('Complete at least 1 set before logging a session.');
      return;
    }
    const totalTarget = activeSplit.exercises.reduce((acc, ex) => acc + ex.sets, 0);
    const expEarned = totalCompleted * EXP_PER_SET;

    setState((prev) => ({
      ...prev,
      history: [
        {
          id: makeId('sess'),
          splitName: activeSplit.name,
          completedAt: new Date().toISOString(),
          totalSetsCompleted: totalCompleted,
          totalSetsTarget: totalTarget,
          expEarned,
        },
        ...prev.history,
      ].slice(0, 100),
      workouts: prev.workouts.map((w, idx) =>
        idx !== activeSplitIdx
          ? w
          : {
              ...w,
              exercises: w.exercises.map((ex) => ({ ...ex, completedSets: 0 })),
            }
      ),
    }));

    notify(`Logged ${activeSplit.name} (${totalCompleted} sets)!`);
  };

  const handleNewCycle = () => {
    setState((prev) => ({
      ...prev,
      workouts: prev.workouts.map((w) => ({
        ...w,
        exercises: w.exercises.map((ex) => ({ ...ex, completedSets: 0 })),
      })),
    }));
    notify('Started new cycle — all sets reset.');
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
    setState((prev) => {
      const fresh = createDefaultState();
      const prMap = new Map<string, number>();
      for (const w of prev.workouts) {
        for (const ex of w.exercises) {
          if (ex.pr > 0) {
            prMap.set(ex.name.trim().toLowerCase(), ex.pr);
          }
        }
      }
      const workouts = fresh.workouts.map((w) => ({
        ...w,
        exercises: w.exercises.map((ex) => ({
          ...ex,
          pr: prMap.get(ex.name.trim().toLowerCase()) ?? 0,
        })),
      }));
      return {
        ...prev,
        activeSplitIndex: 0,
        workouts,
      };
    });
    notify('Splits reset to defaults (PRs preserved).');
  };

  const handleClearHistory = () => {
    setState((prev) => ({ ...prev, history: [], prLog: [] }));
    notify('History cleared.');
  };

  const expPercent = Math.min(100, Math.round((state.exp / EXP_PER_LEVEL) * 100));

  return (
    <div class="app-shell">
      <header class="app-header">
        <div class="header-top">
          <div class="brand">
            <img src="./icon512_rounded.png" alt="" class="brand-logo" width="32" height="32" />
            <h1>Workout Tracker</h1>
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
              {state.settings.soundEnabled ? 'Sound On' : 'Muted'}
            </button>
            {user ? (
              <button type="button" class="btn btn-sm btn-secondary" onClick={() => void signOutUser()}>
                Sign Out
              </button>
            ) : (
              <button type="button" class="btn btn-sm btn-primary" onClick={() => void handleSignIn()}>
                Sign In
              </button>
            )}
          </div>
        </div>

        <div class="sync-row">
          <span class={`sync-pill sync-${syncStatus}`}>
            {user
              ? syncStatus === 'synced'
                ? `Cloud Synced (${user.email ?? 'Signed in'})`
                : syncStatus === 'syncing'
                  ? 'Syncing...'
                  : 'Sync Error (Saved Locally)'
              : 'Local Only — Sign in to sync across devices'}
          </span>
          {showBrowserSignInLink && !user && (
            <a
              href={getStandaloneUrl()}
              target="_blank"
              rel="noopener noreferrer"
              class="sync-link"
            >
              Open in Browser to Sign In
            </a>
          )}
        </div>

        <div class="xp-bar-container" aria-label={`Level ${state.level}, ${state.exp} of ${EXP_PER_LEVEL} EXP`}>
          <div class="xp-meta">
            <span class="xp-level">Level {state.level}</span>
            <span class="xp-numbers">{state.exp} / {EXP_PER_LEVEL} EXP</span>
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
          </button>
        </nav>
      </header>

      <main class="app-main">
        {activeTab === 'workout' && (
          <>
            <div class="split-tabs" role="tablist" aria-label="Workout splits">
              {state.workouts.map((split, idx) => (
                <button
                  key={split.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeSplitIdx}
                  class={`chip ${idx === activeSplitIdx ? 'chip-active' : ''}`}
                  onClick={() => setState((prev) => ({ ...prev, activeSplitIndex: idx }))}
                >
                  {split.name}
                </button>
              ))}
            </div>

            <RestTimer
              defaultSeconds={state.settings.defaultRestSeconds}
              triggerKey={timerTrigger}
              autoStart={state.settings.autoStartTimer}
              onFinished={() => playChime(state.settings.soundEnabled)}
            />

            {activeSplit && activeSplit.exercises.length > 0 ? (
              <div class="exercise-list">
                {activeSplit.exercises.map((ex, idx) => (
                  <ExerciseCard
                    key={ex.id}
                    exercise={ex}
                    onIncrementSet={() => handleIncrementSet(idx)}
                    onDecrementSet={() => handleDecrementSet(idx)}
                    onUpdatePr={(newPr) => handleUpdatePr(idx, newPr)}
                  />
                ))}
              </div>
            ) : (
              <p class="empty-state">
                No exercises in this split yet. Switch to the <strong>Editor</strong> tab to add exercises.
              </p>
            )}

            <div class="session-footer">
              <button type="button" class="btn btn-primary btn-block" onClick={handleCompleteSession}>
                Complete &amp; Log Session
              </button>
              <button type="button" class="btn btn-secondary btn-block" onClick={handleNewCycle}>
                Reset All Sets (New Cycle)
              </button>
            </div>
          </>
        )}

        {activeTab === 'editor' && (
          <WorkoutEditor
            state={state}
            onUpdateWorkouts={handleUpdateWorkouts}
            onUpdateSettings={handleUpdateSettings}
            onImportState={(next) => setState(next)}
            onResetDefaults={handleResetDefaults}
            onNotify={notify}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            history={state.history}
            prLog={state.prLog}
            onClearHistory={handleClearHistory}
          />
        )}
      </main>

      {toast && (
        <div class="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
