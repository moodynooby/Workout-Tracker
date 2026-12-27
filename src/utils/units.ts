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
