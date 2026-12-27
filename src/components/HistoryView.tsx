import { useMemo, useState } from 'preact/hooks';
import type { PrMilestone, SessionLog, WeightUnit } from '../types';
import { formatDuration, formatWeightLabel, formatWeightValue } from '../utils/units';
import { ConfirmDialog } from './ConfirmDialog';

interface HistoryViewProps {
  history: SessionLog[];
  prLog: PrMilestone[];
  unit: WeightUnit;
  onClearHistory: () => void;
  onDeleteSession: (sessionId: string) => void;
  onDeletePr: (prId: string) => void;
  onRepeatSplit: (splitName: string) => void;
}

function formatDate(iso: string): string {
  try {
    const date = new Date(iso);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      ...(sameYear ? {} : { year: 'numeric' }),
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return iso;
  }
}

function computeStreakDays(history: SessionLog[]): number {
  if (history.length === 0) return 0;
  const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const days = new Set(history.map((s) => dayKey(new Date(s.completedAt))));
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  const cursor = new Date(days.has(dayKey(today)) ? today : yesterday);
  if (!days.has(dayKey(cursor))) return 0;

  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function HistoryView({
  history,
  prLog,
  unit,
  onClearHistory,
  onDeleteSession,
  onDeletePr,
  onRepeatSplit,
}: HistoryViewProps) {
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [selectedSplit, setSelectedSplit] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const splitNames = useMemo(() => {
    const set = new Set<string>();
    for (const entry of history) set.add(entry.splitName);
    return Array.from(set);
  }, [history]);

  const stats = useMemo(() => {
    const now = Date.now();
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const thisWeek = history.filter((h) => new Date(h.completedAt).getTime() >= weekAgo).length;
    const totalSets = history.reduce((sum, h) => sum + h.totalSetsCompleted, 0);
    return {
      totalSessions: history.length,
      thisWeek,
      streak: computeStreakDays(history),
      totalSets,
    };
  }, [history]);

  const q = searchQuery.trim().toLowerCase();
  const filteredHistory = history.filter((entry) => {
    if (selectedSplit !== 'ALL' && entry.splitName !== selectedSplit) return false;
    if (q && !entry.splitName.toLowerCase().includes(q)) return false;
    return true;
  });

  const filteredPrs = prLog.filter((pr) => {
    if (q && !pr.exerciseName.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div class="history-view">
      <section class="stats-grid" aria-label="Workout statistics">
        <div class="stat-card">
          <span class="stat-value">{stats.totalSessions}</span>
          <span class="stat-label">Sessions</span>
        </div>
        <div class="stat-card">
          <span class="stat-value">{stats.thisWeek}</span>
          <span class="stat-label">This Week</span>
        </div>
        <div class="stat-card">
          <span class="stat-value">{stats.streak}d</span>
          <span class="stat-label">Streak</span>
        </div>
        <div class="stat-card">
          <span class="stat-value">{prLog.length}</span>
          <span class="stat-label">PRs</span>
        </div>
      </section>

      {(history.length > 0 || prLog.length > 0) && (
        <div class="history-filters">
          <label for="history-search" class="visually-hidden">Search sessions or exercises</label>
          <input
            id="history-search"
            type="search"
            class="text-input compact-input"
            placeholder="Search splits or exercises..."
            value={searchQuery}
            onInput={(e) => setSearchQuery((e.target as HTMLInputElement).value)}
          />
          {splitNames.length > 1 && (
            <div class="split-tabs" role="group" aria-label="Filter sessions by split">
              <button
                type="button"
                class={`chip ${selectedSplit === 'ALL' ? 'chip-active' : ''}`}
                aria-pressed={selectedSplit === 'ALL'}
                onClick={() => setSelectedSplit('ALL')}
              >
                All
              </button>
              {splitNames.map((name) => (
                <button
                  key={name}
                  type="button"
                  class={`chip ${selectedSplit === name ? 'chip-active' : ''}`}
                  aria-pressed={selectedSplit === name}
                  onClick={() => setSelectedSplit(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <section class="panel" aria-labelledby="sessions-heading">
        <div class="panel-header-row">
          <h2 id="sessions-heading" class="panel-title">
            Completed Sessions ({filteredHistory.length})
          </h2>
          {(history.length > 0 || prLog.length > 0) && (
            <button
              type="button"
              class="btn btn-sm btn-danger-soft"
              onClick={() => setConfirmClearOpen(true)}
            >
              Clear Logs
            </button>
          )}
        </div>

        {filteredHistory.length === 0 ? (
          <p class="empty-state">
            {history.length === 0
              ? 'No sessions logged yet. Finish sets on the Workout tab and tap Complete & Log Session.'
              : 'No sessions match your filter.'}
          </p>
        ) : (
          <ul class="log-list">
            {filteredHistory.map((entry) => (
              <li key={entry.id} class="log-item">
                <div class="log-main">
                  <strong>{entry.splitName}</strong>
                  <span class="log-meta">
                    {formatDate(entry.completedAt)}
                    {entry.durationSeconds ? ` · ${formatDuration(entry.durationSeconds)}` : ''}
                  </span>
                </div>
                <div class="log-right">
                  <div class="log-stats">
                    <span class="badge">
                      {entry.totalSetsCompleted}/{entry.totalSetsTarget} sets
                    </span>
                    <span class="badge badge-accent">+{entry.expEarned} EXP</span>
                    {entry.prsHit && entry.prsHit > 0 ? (
                      <span class="badge badge-pr">{entry.prsHit} PR</span>
                    ) : null}
                  </div>
                  <div class="log-actions">
                    <button
                      type="button"
                      class="btn btn-sm btn-ghost"
                      onClick={() => onRepeatSplit(entry.splitName)}
                      aria-label={`Repeat ${entry.splitName} split`}
                    >
                      Repeat
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm btn-danger-soft"
                      onClick={() => onDeleteSession(entry.id)}
                      aria-label={`Delete ${entry.splitName} session`}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="panel" aria-labelledby="pr-log-heading">
        <h2 id="pr-log-heading" class="panel-title">PR Milestones ({filteredPrs.length})</h2>
        {filteredPrs.length === 0 ? (
          <p class="empty-state">
            {prLog.length === 0
              ? 'No PR updates recorded yet. Update any exercise PR to track your strength progression.'
              : 'No PR milestones match your search.'}
          </p>
        ) : (
          <ul class="log-list">
            {filteredPrs.map((pr) => {
              const deltaDisplay = Math.round((formatWeightValue(pr.weightKg, unit) - formatWeightValue(pr.previousKg, unit)) * 10) / 10;
              return (
                <li key={pr.id} class="log-item">
                  <div class="log-main">
                    <strong>{pr.exerciseName}</strong>
                    <span class="log-meta">{formatDate(pr.recordedAt)}</span>
                  </div>
                  <div class="log-right">
                    <div class="log-stats">
                      <span class="badge badge-pr">{formatWeightLabel(pr.weightKg, unit)}</span>
                      {deltaDisplay > 0 && (
                        <span class="badge badge-accent">
                          +{deltaDisplay} {unit.toUpperCase()}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      class="btn btn-sm btn-danger-soft"
                      onClick={() => onDeletePr(pr.id)}
                      aria-label={`Delete ${pr.exerciseName} PR milestone`}
                    >
                      ✕
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear workout history?"
        message="This will permanently delete all logged sessions and PR milestones. Your current PR values and Level will stay intact."
        confirmLabel="Clear Logs"
        destructive
        onConfirm={() => {
          setConfirmClearOpen(false);
          onClearHistory();
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
