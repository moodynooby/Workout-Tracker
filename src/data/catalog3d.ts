import catalogData from './catalog.json';
import { readClip, type Sex } from '../player/asset';

export interface CatalogMuscle {
  name: string;
  share: number;
}

export interface CatalogMistake {
  id: string;
  label: string;
  region: string;
}

export interface CatalogExercise {
  id: string;
  name: string;
  muscles: CatalogMuscle[];
  mistakes: CatalogMistake[];
  frames: number;
  fps: number;
  set?: string;
}

export const CACHE_NAME_3D = 'workout-tracker-3d-v1';
const LOCAL_BASE = './3d-data';
const REMOTE_BASE = 'https://raw.githubusercontent.com/cihataykas/talktofit-3d-exercises/main/data';

export const BUNDLED_3D_IDS = new Set([
  'machine-chest-press',
  'dumbbell-chest-fly',
  'cable-rope-pushdown',
  'cable-rope-overhead-tricep-extension',
  'treadmill-run',
  'lat-pulldown',
  'machine-seated-cable-row',
  'ez-bar-preacher-curl',
  'band-high-face-pull',
  'dumbbell-hammer-curl',
  'machine-leg-press',
  'forward-lunge',
  'bodyweight-squat',
  'machine-leg-extension',
  'lying-leg-curl',
  'single-leg-standing-calf-raise',
  'dumbbell-seated-overhead-press',
  'cable-rope-face-pulls',
  'cable-low-single-arm-lateral-raise',
  'cable-front-raise',
]);

const catalogCache: CatalogExercise[] = catalogData as CatalogExercise[];

export async function loadCatalog3d(): Promise<CatalogExercise[]> {
  return catalogCache;
}

export function getCachedCatalogSync(): CatalogExercise[] | null {
  return catalogCache;
}

const NAME_ALIAS: Record<string, string> = {
  'chest press': 'machine-chest-press',
  'chest fly': 'dumbbell-chest-fly',
  'tricep pushdowns': 'cable-rope-pushdown',
  'tricep pushdown': 'cable-rope-pushdown',
  'tricep overhead extension': 'cable-rope-overhead-tricep-extension',
  cardio: 'treadmill-run',
  'lat pulldown': 'lat-pulldown',
  'seated row': 'machine-seated-cable-row',
  'preacher curl': 'ez-bar-preacher-curl',
  'cable band pull aparts': 'band-high-face-pull',
  'cable hammer curl': 'dumbbell-hammer-curl',
  'leg press': 'machine-leg-press',
  lunges: 'forward-lunge',
  'assisted squats': 'bodyweight-squat',
  'leg extension': 'machine-leg-extension',
  'reverse leg curls': 'lying-leg-curl',
  'calf raise': 'single-leg-standing-calf-raise',
  'shoulder press': 'dumbbell-seated-overhead-press',
  facepulls: 'cable-rope-face-pulls',
  'face pulls': 'cable-rope-face-pulls',
  'cable lateral raise': 'cable-low-single-arm-lateral-raise',
  'cable front raise': 'cable-front-raise',
};

export function findBest3dMatch(name: string, catalog: CatalogExercise[]): CatalogExercise | null {
  const clean = name.trim().toLowerCase();
  if (!clean) return null;

  const aliasId = NAME_ALIAS[clean];
  if (aliasId) {
    const aliased = catalog.find((item) => item.id === aliasId);
    if (aliased) return aliased;
  }

  const exact = catalog.find((item) => item.name.toLowerCase() === clean || item.id === clean);
  if (exact) return exact;

  const words = clean.split(/\s+/).filter((w) => w.length > 2);
  if (words.length === 0) return null;

  let best: CatalogExercise | null = null;
  let bestScore = 0;
  for (const item of catalog) {
    const target = item.name.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (target.includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return bestScore > 0 ? best : null;
}

export async function isExerciseCachedOffline(id: string, sex: Sex): Promise<boolean> {
  if (BUNDLED_3D_IDS.has(id)) return true;
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(CACHE_NAME_3D);
    const match = await cache.match(`${LOCAL_BASE}/clips/${id}-${sex}.bin`);
    return Boolean(match);
  } catch {
    return false;
  }
}

async function ensureCachedFile(relPath: string): Promise<ArrayBuffer> {
  const localUrl = `${LOCAL_BASE}/${relPath}`;
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(CACHE_NAME_3D);
    const existing = await cache.match(localUrl);
    if (existing) {
      return existing.arrayBuffer();
    }
    const localRes = await fetch(localUrl).catch(() => null);
    const ct = localRes?.headers.get('content-type') ?? '';
    if (localRes && localRes.ok && !ct.includes('text/html')) {
      await cache.put(localUrl, localRes.clone());
      return localRes.arrayBuffer();
    }
    const remoteRes = await fetch(`${REMOTE_BASE}/${relPath}`);
    if (!remoteRes.ok) throw new Error(`Failed to fetch ${relPath} (${remoteRes.status})`);
    await cache.put(localUrl, remoteRes.clone());
    return remoteRes.arrayBuffer();
  }
  const remoteRes = await fetch(`${REMOTE_BASE}/${relPath}`);
  if (!remoteRes.ok) throw new Error(`Failed to fetch ${relPath} (${remoteRes.status})`);
  return remoteRes.arrayBuffer();
}

export async function cacheExerciseOffline(id: string, sex: Sex): Promise<void> {
  const buf = await ensureCachedFile(`clips/${id}-${sex}.bin`);
  const asset = readClip(buf);
  const h = asset.header;
  const equipNames = new Set<string>();
  if (h.prop) equipNames.add(h.prop);
  if (h.stationary) equipNames.add(h.stationary);
  if (Array.isArray(h.pieces)) {
    for (const p of h.pieces) equipNames.add(p[0]);
  }
  if (Array.isArray(h.rigid)) {
    for (const r of h.rigid) equipNames.add(r);
  }
  await ensureCachedFile(`rigs/${h.rig}.json`);
  await ensureCachedFile(`rigs/${h.rig}.bin`);
  await Promise.all(
    [...equipNames].flatMap((eq) => [
      ensureCachedFile(`equipment/${eq}.json`),
      ensureCachedFile(`equipment/${eq}.bin`),
    ])
  );
}
