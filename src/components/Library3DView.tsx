import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  BUNDLED_3D_IDS,
  CACHE_NAME_3D,
  cacheExerciseOffline,
  findBest3dMatch,
  loadCatalog3d,
  type CatalogExercise,
} from '../data/catalog3d';
import type { Sex } from '../player';
import type { WorkoutSplit } from '../types';

interface Library3DViewProps {
  activeSplit: WorkoutSplit | undefined;
  sex: Sex;
  onChangeSex: (sex: Sex) => void;
  onOpen3d: (exercise: CatalogExercise) => void;
  onAddExerciseToSplit: (exercise: CatalogExercise) => void;
  onNotify: (msg: string) => void;
}

const MUSCLE_FILTERS = [
  'All',
  'Chest',
  'Lats',
  'Upper Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Quads',
  'Glutes',
  'Hamstrings',
  'Calves',
  'Abs',
] as const;

const PAGE_SIZE = 30;

export function Library3DView({
  activeSplit,
  sex,
  onChangeSex,
  onOpen3d,
  onAddExerciseToSplit,
  onNotify,
}: Library3DViewProps) {
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<string>('All');
  const [offlineOnly, setOfflineOnly] = useState(false);
  const [cachedIds, setCachedIds] = useState<Set<string>>(() => new Set(BUNDLED_3D_IDS));
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [cachingSplit, setCachingSplit] = useState(false);
  const [cacheProgress, setCacheProgress] = useState('');

  const refreshCachedIds = async () => {
    const next = new Set(BUNDLED_3D_IDS);
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(CACHE_NAME_3D);
        const keys = await cache.keys();
        const suffix = `-${sex}.bin`;
        for (const req of keys) {
          const url = req.url;
          const idx = url.indexOf('/clips/');
          if (idx !== -1 && url.endsWith(suffix)) {
            next.add(url.slice(idx + 7, -suffix.length));
          }
        }
      } catch {
        // Ignore cache inspection error
      }
    }
    setCachedIds(next);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadCatalog3d()
      .then((data) => {
        if (cancelled) return;
        setCatalog(data);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError('Could not load 3D exercise catalog.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void refreshCachedIds();
  }, [sex]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((ex) => {
      if (offlineOnly && !cachedIds.has(ex.id)) return false;
      if (muscleFilter !== 'All') {
        const hasMuscle = ex.muscles.some((m) =>
          m.name.toLowerCase().includes(muscleFilter.toLowerCase())
        );
        if (!hasMuscle) return false;
      }
      if (q) {
        const inName = ex.name.toLowerCase().includes(q);
        const inMuscle = ex.muscles.some((m) => m.name.toLowerCase().includes(q));
        if (!inName && !inMuscle) return false;
      }
      return true;
    });
  }, [catalog, query, muscleFilter, offlineOnly, cachedIds]);

  const visibleItems = filtered.slice(0, visibleCount);

  const handleCacheActiveSplit = async () => {
    if (!activeSplit || catalog.length === 0) return;
    setCachingSplit(true);
    const idsToCache: string[] = [];
    for (const ex of activeSplit.exercises) {
      const id = ex.exercise3dId || findBest3dMatch(ex.name, catalog)?.id;
      if (id && !idsToCache.includes(id)) {
        idsToCache.push(id);
      }
    }

    let done = 0;
    let failed = 0;
    for (const id of idsToCache) {
      setCacheProgress(`Caching ${done + 1}/${idsToCache.length}...`);
      try {
        await cacheExerciseOffline(id, sex);
      } catch {
        failed += 1;
      }
      done += 1;
    }

    await refreshCachedIds();
    setCachingSplit(false);
    setCacheProgress('');
    if (failed === 0) {
      onNotify(`Cached ${idsToCache.length} 3D exercises for "${activeSplit.name}" offline!`);
    } else {
      onNotify(`Cached ${idsToCache.length - failed}/${idsToCache.length} exercises (${failed} failed).`);
    }
  };

  return (
    <div class="library3d">
      <section class="panel">
        <div class="library3d-top">
          <div>
            <h2 class="panel-title">3D Exercise Guide ({catalog.length})</h2>
            <p class="library3d-sub">
              {cachedIds.size} offline ready ({sex}) • Tap any exercise to view 3D form &amp; mistakes
            </p>
          </div>
          <div class="viewer3d-sex-toggle" role="group" aria-label="Default 3D body model">
            <button
              type="button"
              class={`chip chip-sm ${sex === 'male' ? 'chip-active' : ''}`}
              onClick={() => onChangeSex('male')}
            >
              Male
            </button>
            <button
              type="button"
              class={`chip chip-sm ${sex === 'female' ? 'chip-active' : ''}`}
              onClick={() => onChangeSex('female')}
            >
              Female
            </button>
          </div>
        </div>

        {activeSplit && activeSplit.exercises.length > 0 && (
          <div class="library3d-offline-bar">
            <button
              type="button"
              class="btn btn-sm btn-secondary"
              disabled={cachingSplit || loading}
              onClick={() => void handleCacheActiveSplit()}
            >
              {cachingSplit ? cacheProgress : `Download "${activeSplit.name}" 3D for Offline`}
            </button>
            <label class="library3d-check">
              <input
                type="checkbox"
                checked={offlineOnly}
                onChange={(e) => {
                  setOfflineOnly((e.target as HTMLInputElement).checked);
                  setVisibleCount(PAGE_SIZE);
                }}
              />
              <span>Offline ready only</span>
            </label>
          </div>
        )}

        <div class="library3d-search-row">
          <input
            type="search"
            class="field-input"
            placeholder="Search 680 exercises or muscles (e.g. Squat, Lats)..."
            aria-label="Search 3D exercises"
            value={query}
            onInput={(e) => {
              setQuery((e.target as HTMLInputElement).value);
              setVisibleCount(PAGE_SIZE);
            }}
          />
        </div>

        <div class="library3d-muscles" role="tablist" aria-label="Filter by muscle group">
          {MUSCLE_FILTERS.map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={muscleFilter === m}
              class={`chip chip-sm ${muscleFilter === m ? 'chip-active' : ''}`}
              onClick={() => {
                setMuscleFilter(m);
                setVisibleCount(PAGE_SIZE);
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </section>

      {loading && <p class="empty-state">Loading 680-exercise 3D catalog...</p>}
      {error && <p class="empty-state" role="alert">{error}</p>}

      {!loading && !error && filtered.length === 0 && (
        <p class="empty-state">No exercises match "{query}".</p>
      )}

      {!loading && !error && visibleItems.length > 0 && (
        <div class="library3d-list">
          {visibleItems.map((ex) => {
            const isOffline = cachedIds.has(ex.id);
            const topMuscles = ex.muscles.slice(0, 3).map((m) => m.name).join(', ');
            return (
              <article key={ex.id} class="library3d-card">
                <div class="library3d-card-main">
                  <div class="library3d-card-title-row">
                    <h3 class="library3d-card-title">{ex.name}</h3>
                    {isOffline && <span class="badge badge-offline">Offline</span>}
                  </div>
                  <p class="library3d-card-meta">
                    {topMuscles || 'Full Body'}
                    {ex.mistakes.length > 0 ? ` • ${ex.mistakes.length} form checks` : ''}
                  </p>
                </div>
                <div class="library3d-card-actions">
                  <button
                    type="button"
                    class="btn btn-sm btn-primary"
                    onClick={() => onOpen3d(ex)}
                  >
                    3D View
                  </button>
                  {activeSplit && (
                    <button
                      type="button"
                      class="btn btn-sm btn-secondary"
                      onClick={() => onAddExerciseToSplit(ex)}
                      title={`Add to ${activeSplit.name}`}
                    >
                      + {activeSplit.name}
                    </button>
                  )}
                </div>
              </article>
            );
          })}

          {visibleCount < filtered.length && (
            <button
              type="button"
              class="btn btn-secondary btn-block"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            >
              Show More ({filtered.length - visibleCount} remaining)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
