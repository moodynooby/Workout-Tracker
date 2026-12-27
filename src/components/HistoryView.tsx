import { useState } from 'preact/hooks';
import type { PrMilestone, SessionLog } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface HistoryViewProps {
  history: SessionLog[];
  prLog: PrMilestone[];
  onClearHistory: () => void;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function HistoryView({ history, prLog, onClearHistory }: HistoryViewProps) {
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  return (
    <div class="history-view">
      <section class="panel" aria-labelledby="sessions-heading">
        <div class="panel-header-row">
          <h2 id="sessions-heading" class="panel-title">Completed Sessions ({history.length})</h2>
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

        {history.length === 0 ? (
          <p class="empty-state">
            No sessions logged yet. Finish sets on the Workout tab and tap <strong>Complete &amp; Log Session</strong>.
          </p>
        ) : (
          <ul class="log-list">
            {history.map((entry) => (
              <li key={entry.id} class="log-item">
                <div class="log-main">
                  <strong>{entry.splitName}</strong>
                  <span class="log-meta">{formatDate(entry.completedAt)}</span>
                </div>
                <div class="log-stats">
                  <span class="badge">
                    {entry.totalSetsCompleted}/{entry.totalSetsTarget} sets
                  </span>
                  <span class="badge badge-accent">+{entry.expEarned} EXP</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="panel" aria-labelledby="pr-log-heading">
        <h2 id="pr-log-heading" class="panel-title">PR Milestones ({prLog.length})</h2>
        {prLog.length === 0 ? (
          <p class="empty-state">
            No PR updates recorded yet. Update any exercise&apos;s PR (KG) to track your strength progression.
          </p>
        ) : (
          <ul class="log-list">
            {prLog.map((pr) => {
              const delta = Math.round((pr.weightKg - pr.previousKg) * 10) / 10;
              return (
                <li key={pr.id} class="log-item">
                  <div class="log-main">
                    <strong>{pr.exerciseName}</strong>
                    <span class="log-meta">{formatDate(pr.recordedAt)}</span>
                  </div>
                  <div class="log-stats">
                    <span class="badge badge-pr">{pr.weightKg} KG</span>
                    {delta > 0 && <span class="badge badge-accent">+{delta} KG</span>}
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
