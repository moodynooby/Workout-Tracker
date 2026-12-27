import type { WeightUnit } from '../types';

const KG_TO_LB = 2.2046226218;

export function roundWeight(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatWeightValue(kg: number, unit: WeightUnit): number {
  const raw = unit === 'lb' ? kg * KG_TO_LB : kg;
  return Math.round(raw * 10) / 10;
}

export function toKg(valueInUnit: number, unit: WeightUnit): number {
  const raw = unit === 'lb' ? valueInUnit / KG_TO_LB : valueInUnit;
  return Math.max(0, roundWeight(raw));
}

export function formatWeightLabel(kg: number, unit: WeightUnit): string {
  const val = formatWeightValue(kg, unit);
  return `${val} ${unit.toUpperCase()}`;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  if (mins > 0) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  return `${secs}s`;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const DEFAULT_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];
export const DEFAULT_PLATES_LB = [45, 35, 25, 10, 5, 2.5];

export interface BarbellPlateResult {
  perSide: Array<{ weight: number; count: number }>;
  achievedTotal: number;
  remainder: number;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function calculateBarbellPlates(
  targetWeight: number,
  barWeight: number,
  plateSizes: number[],
): BarbellPlateResult {
  const safeBar = Number.isFinite(barWeight) && barWeight > 0 ? round3(barWeight) : 0;
  const safeTarget = Number.isFinite(targetWeight) && targetWeight > 0 ? round3(targetWeight) : 0;

  if (safeTarget <= safeBar) {
    return {
      perSide: [],
      achievedTotal: safeBar,
      remainder: 0,
    };
  }

  const sortedSizes = Array.from(
    new Set(plateSizes.filter((size) => Number.isFinite(size) && size > 0).map(round3)),
  ).sort((a, b) => b - a);

  let remainingPerSide = round3((safeTarget - safeBar) / 2);
  const perSide: Array<{ weight: number; count: number }> = [];

  for (const weight of sortedSizes) {
    if (remainingPerSide + 1e-9 < weight) continue;
    const count = Math.floor((remainingPerSide + 1e-9) / weight);
    if (count > 0) {
      perSide.push({ weight, count });
      remainingPerSide = round3(remainingPerSide - count * weight);
    }
  }

  const loadedPerSide = round3(perSide.reduce((sum, plate) => sum + plate.weight * plate.count, 0));
  const achievedTotal = round3(safeBar + loadedPerSide * 2);
  const remainder = Math.max(0, round3(safeTarget - achievedTotal));

  return {
    perSide,
    achievedTotal,
    remainder,
  };
}

