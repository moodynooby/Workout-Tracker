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

type ChartMetric = 'sessions' | 'sets';
type PrViewMode = 'timeline' | 'byExercise';

interface WeeklyBucket {
  key: string;
  label: string;
  sessions: number;
  sets: number;
  isCurrent: boolean;
}

interface ExercisePrGroup {
  key: string;
  displayName: string;
  chronological: PrMilestone[];
  newestFirst: PrMilestone[];
  earliest: PrMilestone;
  latest: PrMilestone;
  latestMs: number;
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

function formatShortDate(iso: string): string {
  try {
    const date = new Date(iso);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      ...(sameYear ? {} : { year: 'numeric' }),
    }).format(date);
  } catch {
    return iso;
  }
}

function getLocalMondayStart(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = start.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diffToMonday);
  return start;
}

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computeWeeklyStreak(history: SessionLog[]): number {
  if (history.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const session of history) {
    const parsed = new Date(session.completedAt);
    if (Number.isNaN(parsed.getTime())) continue;
    const key = toDateKey(getLocalMondayStart(parsed));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const cursor = getLocalMondayStart(new Date());
  if ((counts.get(toDateKey(cursor)) ?? 0) < 2) {
    cursor.setDate(cursor.getDate() - 7);
    if ((counts.get(toDateKey(cursor)) ?? 0) < 2) return 0;
  }

  let streak = 0;
  while ((counts.get(toDateKey(cursor)) ?? 0) >= 2) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 7);
  }
  return streak;
}

function buildLastEightWeeks(history: SessionLog[]): WeeklyBucket[] {
  const currentWeekStart = getLocalMondayStart(new Date());
  const buckets: WeeklyBucket[] = [];
  const bucketMap = new Map<string, WeeklyBucket>();

  for (let i = 7; i >= 0; i -= 1) {
    const start = new Date(currentWeekStart);
    start.setDate(start.getDate() - i * 7);
    const key = toDateKey(start);
    const bucket: WeeklyBucket = {
      key,
      label: `${start.getMonth() + 1}/${start.getDate()}`,
      sessions: 0,
      sets: 0,
      isCurrent: i === 0,
    };
    buckets.push(bucket);
    bucketMap.set(key, bucket);
  }

  for (const session of history) {
    const parsed = new Date(session.completedAt);
    if (Number.isNaN(parsed.getTime())) continue;
    const bucket = bucketMap.get(toDateKey(getLocalMondayStart(parsed)));
    if (bucket) {
      bucket.sessions += 1;
      bucket.sets += session.totalSetsCompleted;
    }
  }

  return buckets;
}

function getDeltaDisplay(currentKg: number, baselineKg: number, unit: WeightUnit): number {
  const diff = Math.round((formatWeightValue(currentKg, unit) - formatWeightValue(baselineKg, unit)) * 10) / 10;
  return diff === 0 ? 0 : diff;
}

const toggleGroupStyle = {
  display: 'inline-flex',
  padding: '2px',
  borderRadius: '9px',
  backgroundColor: 'var(--surface-alt)',
  border: '1px solid var(--border)',
  gap: '2px',
  flexShrink: 0,
};

function getToggleButtonStyle(active: boolean) {
  return {
    font: 'inherit',
    fontSize: '0.75rem',
    fontWeight: 700,
    minHeight: '30px',
    padding: '0.2rem 0.55rem',
    borderRadius: '7px',
    border: 0,
    cursor: 'pointer',
    whiteSpace: 'nowrap' as const,
    backgroundColor: active ? 'var(--accent)' : 'transparent',
    color: active ? 'var(--accent-text)' : 'var(--muted)',
    transition: 'background-color 0.15s ease, color 0.15s ease',
  };
}

function WeeklyTrendChart({
  buckets,
  metric,
}: {
  buckets: WeeklyBucket[];
  metric: ChartMetric;
}) {
  const width = 360;
  const height = 132;
  const padX = 8;
  const padTop = 22;
  const padBottom = 26;
  const chartWidth = width - padX * 2;
  const chartHeight = height - padTop - padBottom;
  const baselineY = padTop + chartHeight;
  const slotWidth = chartWidth / buckets.length;
  const barWidth = 26;

  const values = buckets.map((b) => (metric === 'sessions' ? b.sessions : b.sets));
  const maxValue = Math.max(1, ...values);
  const total = values.reduce((sum, v) => sum + v, 0);
  const activeWeeks = values.filter((v) => v > 0).length;
  const peak = Math.max(0, ...values);
  const metricWord = metric === 'sessions' ? 'sessions' : 'sets';

  const summaryLabel = `Last 8 weeks ${metricWord}: ${total} total across ${activeWeeks} active ${
    activeWeeks === 1 ? 'week' : 'weeks'
  }, peak ${peak}. ${buckets
    .map((b, i) => `${b.label}: ${values[i]}`)
    .join(', ')}.`;

  const showGoalLine = metric === 'sessions' && maxValue >= 2;
  const goalY = baselineY - (2 / maxValue) * chartHeight;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={summaryLabel}
      style={{
        display: 'block',
        width: '100%',
        height: 'auto',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <line
        x1={padX}
        y1={baselineY}
        x2={width - padX}
        y2={baselineY}
        stroke="var(--border)"
        stroke-width="1"
      />
      {showGoalLine && (
        <line
          x1={padX}
          y1={goalY}
          x2={width - padX}
          y2={goalY}
          stroke="var(--border)"
          stroke-width="1"
          stroke-dasharray="3 3"
        />
      )}
      {buckets.map((bucket, idx) => {
        const val = values[idx];
        const x = padX + idx * slotWidth + (slotWidth - barWidth) / 2;
        const cx = x + barWidth / 2;
        const barHeight = val > 0 ? Math.max(6, (val / maxValue) * chartHeight) : 3;
        const y = baselineY - barHeight;

        return (
          <g key={bucket.key}>
            <rect
              x={x}
              y={y}
              width={barWidth}
              height={barHeight}
              rx={val > 0 ? 5 : 1.5}
              ry={val > 0 ? 5 : 1.5}
              fill={val > 0 ? 'var(--accent)' : 'var(--surface-alt)'}
              fill-opacity={val > 0 ? (bucket.isCurrent ? 1 : 0.65) : 1}
            />
            {val > 0 && (
              <text
                x={cx}
                y={y - 5}
                text-anchor="middle"
                font-size="11"
                font-weight={bucket.isCurrent ? '700' : '600'}
                fill="var(--text)"
              >
                {val}
              </text>
            )}
            <text
              x={cx}
              y={baselineY + 16}
              text-anchor="middle"
              font-size="10"
              font-weight={bucket.isCurrent ? '700' : '500'}
              fill={bucket.isCurrent ? 'var(--text)' : 'var(--muted)'}
            >
              {bucket.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function PrSparkline({
  name,
  chronological,
  unit,
}: {
  name: string;
  chronological: PrMilestone[];
  unit: WeightUnit;
}) {
  const width = 280;
  const height = 56;
  const padX = 10;
  const padY = 10;
  const innerWidth = width - padX * 2;
  const innerHeight = height - padY * 2;

  const displayValues = chronological.map((pr) => formatWeightValue(pr.weightKg, unit));
  const minVal = Math.min(...displayValues);
  const maxVal = Math.max(...displayValues);
  const range = maxVal - minVal;

  const coords = displayValues.map((val, idx) => {
    const x =
      chronological.length === 1
        ? padX + innerWidth / 2
        : padX + (idx / (chronological.length - 1)) * innerWidth;
    const y =
      range === 0 ? padY + innerHeight / 2 : padY + (1 - (val - minVal) / range) * innerHeight;
    return { x, y };
  });

  const linePoints = coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaBottomY = height - padY + 4;
  const areaPoints = `${coords[0].x.toFixed(1)},${areaBottomY} ${linePoints} ${coords[
    coords.length - 1
  ].x.toFixed(1)},${areaBottomY}`;

  const earliest = chronological[0];
  const latest = chronological[chronological.length - 1];

  return (
    <div
      style={{
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: '8px',
        padding: '0.45rem 0.625rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.25rem',
      }}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${name} PR progression from ${formatWeightLabel(
          earliest.weightKg,
          unit
        )} to ${formatWeightLabel(latest.weightKg, unit)} across ${
          chronological.length
        } milestones`}
        style={{
          display: 'block',
          width: '100%',
          height: 'auto',
        }}
      >
        <polygon points={areaPoints} fill="var(--pr)" fill-opacity="0.12" />
        <polyline
          fill="none"
          stroke="var(--pr)"
          stroke-width="2.25"
          stroke-linecap="round"
          stroke-linejoin="round"
          points={linePoints}
        />
        {coords.map((p, idx) => (
          <circle
            key={chronological[idx].id}
            cx={p.x}
            cy={p.y}
            r={idx === coords.length - 1 ? 3.5 : 2.5}
            fill="var(--pr)"
          />
        ))}
      </svg>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: '0.5rem',
          fontSize: '0.6875rem',
          color: 'var(--muted)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span>
          {formatShortDate(earliest.recordedAt)} · {formatWeightLabel(earliest.weightKg, unit)}
        </span>
        <span>
          {formatShortDate(latest.recordedAt)} · {formatWeightLabel(latest.weightKg, unit)}
        </span>
      </div>
    </div>
  );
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
  const [chartMetric, setChartMetric] = useState<ChartMetric>('sessions');
  const [prViewMode, setPrViewMode] = useState<PrViewMode>('timeline');
  const [expandedExerciseKey, setExpandedExerciseKey] = useState<string | null>(null);

  const splitNames = useMemo(() => {
    const set = new Set<string>();
    for (const entry of history) set.add(entry.splitName);
    return Array.from(set);
  }, [history]);

  const weeklyBuckets = useMemo(() => buildLastEightWeeks(history), [history]);

  const stats = useMemo(() => {
    const currentWeekCount = weeklyBuckets[weeklyBuckets.length - 1]?.sessions ?? 0;
    const totalSets = history.reduce((sum, h) => sum + h.totalSetsCompleted, 0);
    return {
      totalSessions: history.length,
      thisWeek: currentWeekCount,
      weeklyStreak: computeWeeklyStreak(history),
      totalSets,
    };
  }, [history, weeklyBuckets]);

  const q = searchQuery.trim().toLowerCase();
  const isFiltered = selectedSplit !== 'ALL' || q.length > 0;

  const filteredHistory = useMemo(
    () =>
      history.filter((entry) => {
        if (selectedSplit !== 'ALL' && entry.splitName !== selectedSplit) return false;
        if (q && !entry.splitName.toLowerCase().includes(q)) return false;
        return true;
      }),
    [history, selectedSplit, q]
  );

  const filteredSets = useMemo(
    () => filteredHistory.reduce((sum, entry) => sum + entry.totalSetsCompleted, 0),
    [filteredHistory]
  );

  const filteredPrs = useMemo(
    () =>
      prLog.filter((pr) => {
        if (q && !pr.exerciseName.toLowerCase().includes(q)) return false;
        return true;
      }),
    [prLog, q]
  );

  const groupedPrs = useMemo<ExercisePrGroup[]>(() => {
    const map = new Map<string, PrMilestone[]>();
    for (const pr of filteredPrs) {
      const key = pr.exerciseName.trim().toLowerCase();
      const list = map.get(key);
      if (list) {
        list.push(pr);
      } else {
        map.set(key, [pr]);
      }
    }

    const groups: ExercisePrGroup[] = [];
    for (const [key, items] of map.entries()) {
      const chronological = [...items].sort((a, b) => {
        const ta = new Date(a.recordedAt).getTime();
        const tb = new Date(b.recordedAt).getTime();
        const safeA = Number.isNaN(ta) ? 0 : ta;
        const safeB = Number.isNaN(tb) ? 0 : tb;
        return safeA - safeB;
      });
      const newestFirst = [...chronological].reverse();
      const earliest = chronological[0];
      const latest = chronological[chronological.length - 1];
      const latestMs = new Date(latest.recordedAt).getTime();

      groups.push({
        key,
        displayName: latest.exerciseName,
        chronological,
        newestFirst,
        earliest,
        latest,
        latestMs: Number.isNaN(latestMs) ? 0 : latestMs,
      });
    }

    groups.sort((a, b) => b.latestMs - a.latestMs);
    return groups;
  }, [filteredPrs]);

  return (
    <div class="history-view">
      <section class="stats-grid" aria-label="Workout statistics">
        <div class="stat-card">
          <span class="stat-value">{stats.totalSessions}</span>
          <span class="stat-label">Sessions</span>
          <span
            style={{
              fontSize: '0.6875rem',
              fontWeight: 600,
              color: 'var(--muted)',
              fontVariantNumeric: 'tabular-nums',
              marginTop: '0.05rem',
            }}
          >
            {stats.totalSets} {stats.totalSets === 1 ? 'set' : 'sets'}
          </span>
        </div>
        <div class="stat-card">
          <span class="stat-value">{stats.thisWeek}</span>
          <span class="stat-label" style={{ textAlign: 'center' }}>
            This Week
          </span>
        </div>
        <div class="stat-card">
          <span class="stat-value">{stats.weeklyStreak}w</span>
          <span class="stat-label" style={{ textAlign: 'center', lineHeight: 1.2 }}>
            Streak (2+/wk)
          </span>
        </div>
        <div class="stat-card">
          <span class="stat-value">{prLog.length}</span>
          <span class="stat-label">PRs</span>
        </div>
      </section>

      <section class="panel" aria-labelledby="weekly-trend-heading">
        <div class="panel-header-row" style={{ flexWrap: 'wrap' }}>
          <h2 id="weekly-trend-heading" class="panel-title">
            Last 8 Weeks
          </h2>
          {history.length > 0 && (
            <div role="group" aria-label="Weekly trend metric" style={toggleGroupStyle}>
              <button
                type="button"
                aria-pressed={chartMetric === 'sessions'}
                onClick={() => setChartMetric('sessions')}
                style={getToggleButtonStyle(chartMetric === 'sessions')}
              >
                Sessions
              </button>
              <button
                type="button"
                aria-pressed={chartMetric === 'sets'}
                onClick={() => setChartMetric('sets')}
                style={getToggleButtonStyle(chartMetric === 'sets')}
              >
                Sets
              </button>
            </div>
          )}
        </div>
        {history.length === 0 ? (
          <p class="empty-state" style={{ padding: '0.75rem 0.5rem' }}>
            Log workouts to see your 8-week trend.
          </p>
        ) : (
          <WeeklyTrendChart buckets={weeklyBuckets} metric={chartMetric} />
        )}
      </section>

      {(history.length > 0 || prLog.length > 0) && (
        <div class="history-filters">
          <label for="history-search" class="visually-hidden">
            Search sessions or exercises
          </label>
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
          {isFiltered && (
            <p
              aria-live="polite"
              style={{
                margin: 0,
                fontSize: '0.75rem',
                color: 'var(--muted)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Showing{' '}
              <strong style={{ color: 'var(--text)' }}>
                {filteredHistory.length} {filteredHistory.length === 1 ? 'session' : 'sessions'}
              </strong>
              {' · '}
              {filteredSets} {filteredSets === 1 ? 'set' : 'sets'}
              {' · '}
              {filteredPrs.length} {filteredPrs.length === 1 ? 'PR' : 'PRs'}
              {selectedSplit !== 'ALL' ? ` · ${selectedSplit}` : ''}
              {q ? ` · “${searchQuery.trim()}”` : ''}
            </p>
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
        <div class="panel-header-row" style={{ flexWrap: 'wrap' }}>
          <h2 id="pr-log-heading" class="panel-title">
            PR Milestones ({filteredPrs.length})
          </h2>
          {filteredPrs.length > 0 && (
            <div role="group" aria-label="PR milestones view" style={toggleGroupStyle}>
              <button
                type="button"
                aria-pressed={prViewMode === 'timeline'}
                onClick={() => setPrViewMode('timeline')}
                style={getToggleButtonStyle(prViewMode === 'timeline')}
              >
                Timeline
              </button>
              <button
                type="button"
                aria-pressed={prViewMode === 'byExercise'}
                onClick={() => setPrViewMode('byExercise')}
                style={getToggleButtonStyle(prViewMode === 'byExercise')}
              >
                By Exercise
              </button>
            </div>
          )}
        </div>

        {filteredPrs.length === 0 ? (
          <p class="empty-state">
            {prLog.length === 0
              ? 'No PR updates recorded yet. Update any exercise PR to track your strength progression.'
              : 'No PR milestones match your search.'}
          </p>
        ) : prViewMode === 'timeline' ? (
          <ul class="log-list">
            {filteredPrs.map((pr) => {
              const deltaDisplay = getDeltaDisplay(pr.weightKg, pr.previousKg, unit);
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
        ) : (
          <ul class="log-list">
            {groupedPrs.map((group, idx) => {
              const isExpanded = expandedExerciseKey === group.key;
              const panelId = `pr-group-panel-${idx}`;
              const totalGain = getDeltaDisplay(group.latest.weightKg, group.earliest.weightKg, unit);
              const count = group.chronological.length;

              return (
                <li
                  key={group.key}
                  class="log-item"
                  style={{
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    padding: 0,
                    gap: 0,
                    overflow: 'hidden',
                  }}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={panelId}
                    onClick={() =>
                      setExpandedExerciseKey((prev) => (prev === group.key ? null : group.key))
                    }
                    style={{
                      font: 'inherit',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      width: '100%',
                      minHeight: '48px',
                      padding: '0.625rem 0.75rem',
                      border: 0,
                      background: 'transparent',
                      color: 'var(--text)',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div class="log-main">
                      <strong>{group.displayName}</strong>
                      <span class="log-meta">
                        {count} {count === 1 ? 'milestone' : 'milestones'}
                      </span>
                    </div>
                    <div class="log-right">
                      <div class="log-stats">
                        <span class="badge badge-pr">
                          {formatWeightLabel(group.latest.weightKg, unit)}
                        </span>
                        {totalGain > 0 ? (
                          <span class="badge badge-accent">
                            +{totalGain} {unit.toUpperCase()}
                          </span>
                        ) : totalGain < 0 ? (
                          <span class="badge">
                            {totalGain} {unit.toUpperCase()}
                          </span>
                        ) : count >= 2 ? (
                          <span class="badge">0 {unit.toUpperCase()}</span>
                        ) : null}
                      </div>
                      <span
                        aria-hidden="true"
                        style={{
                          fontSize: '0.875rem',
                          color: 'var(--muted)',
                          width: '1rem',
                          textAlign: 'center',
                        }}
                      >
                        {isExpanded ? '▾' : '▸'}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div
                      id={panelId}
                      style={{
                        borderTop: '1px dashed var(--border)',
                        padding: '0.625rem 0.75rem 0.75rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem',
                      }}
                    >
                      {count >= 2 && (
                        <PrSparkline
                          name={group.displayName}
                          chronological={group.chronological}
                          unit={unit}
                        />
                      )}
                      <ul class="log-list">
                        {group.newestFirst.map((pr) => {
                          const deltaDisplay = getDeltaDisplay(pr.weightKg, pr.previousKg, unit);
                          return (
                            <li
                              key={pr.id}
                              class="log-item"
                              style={{
                                backgroundColor: 'var(--surface)',
                                padding: '0.5rem 0.625rem',
                              }}
                            >
                              <div class="log-main">
                                <span class="log-meta">{formatDate(pr.recordedAt)}</span>
                              </div>
                              <div class="log-right">
                                <div class="log-stats">
                                  <span class="badge badge-pr">
                                    {formatWeightLabel(pr.weightKg, unit)}
                                  </span>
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
                                  aria-label={`Delete ${pr.exerciseName} PR milestone from ${formatDate(
                                    pr.recordedAt
                                  )}`}
                                >
                                  ✕
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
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
