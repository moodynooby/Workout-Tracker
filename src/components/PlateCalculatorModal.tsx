import { useEffect, useId, useMemo, useState } from 'preact/hooks';
import type { WeightUnit } from '../types';
import {
  DEFAULT_PLATES_KG,
  DEFAULT_PLATES_LB,
  calculateBarbellPlates,
  formatWeightValue,
  toKg,
} from '../utils/units';
import { ModalDialog } from './ConfirmDialog';

export interface PlateCalculatorModalProps {
  open: boolean;
  initialWeightKg: number;
  exerciseName: string;
  unit: WeightUnit;
  onClose: () => void;
  onApplyWeight?: (weightKg: number) => void;
}

const BAR_WEIGHTS: Record<WeightUnit, [number, number]> = {
  kg: [20, 15],
  lb: [45, 35],
};

function roundDisplay(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function getPlateSizeClass(weight: number, unit: WeightUnit): string {
  if (unit === 'kg') {
    if (weight >= 25) return 'plate-chip-xl';
    if (weight >= 20) return 'plate-chip-lg';
    if (weight >= 15) return 'plate-chip-md';
    if (weight >= 10) return 'plate-chip-sm';
    return 'plate-chip-xs';
  }
  if (weight >= 45) return 'plate-chip-xl';
  if (weight >= 35) return 'plate-chip-lg';
  if (weight >= 25) return 'plate-chip-md';
  if (weight >= 10) return 'plate-chip-sm';
  return 'plate-chip-xs';
}

export function PlateCalculatorModal({
  open,
  initialWeightKg,
  exerciseName,
  unit,
  onClose,
  onApplyWeight,
}: PlateCalculatorModalProps) {
  const inputId = useId();
  const barOptions = BAR_WEIGHTS[unit];
  const plateSizes = unit === 'lb' ? DEFAULT_PLATES_LB : DEFAULT_PLATES_KG;
  const step = unit === 'lb' ? 5 : 2.5;
  const unitLabel = unit.toUpperCase();

  const [barWeight, setBarWeight] = useState<number>(barOptions[0]);
  const [targetInput, setTargetInput] = useState<string>(() =>
    String(formatWeightValue(initialWeightKg, unit)),
  );

  useEffect(() => {
    setBarWeight((current) => (barOptions.includes(current) ? current : barOptions[0]));
  }, [unit]);

  useEffect(() => {
    if (open) {
      setTargetInput(String(formatWeightValue(initialWeightKg, unit)));
      setBarWeight((current) => (barOptions.includes(current) ? current : barOptions[0]));
    }
  }, [open, initialWeightKg, unit]);

  const parsedTarget = Number.parseFloat(targetInput);
  const targetWeight = Number.isFinite(parsedTarget) && parsedTarget >= 0 ? parsedTarget : 0;

  const { perSide, achievedTotal, remainder } = useMemo(
    () => calculateBarbellPlates(targetWeight, barWeight, plateSizes),
    [targetWeight, barWeight, plateSizes],
  );

  const expandedPlates = useMemo(() => {
    const list: number[] = [];
    for (const plate of perSide) {
      for (let i = 0; i < plate.count; i += 1) {
        list.push(plate.weight);
      }
    }
    return list;
  }, [perSide]);

  const perSideTotal = useMemo(
    () => roundDisplay(perSide.reduce((sum, plate) => sum + plate.weight * plate.count, 0)),
    [perSide],
  );

  const handleAdjustTarget = (delta: number) => {
    const base = Number.isFinite(parsedTarget) ? parsedTarget : barWeight;
    const next = Math.max(0, roundDisplay(base + delta));
    setTargetInput(String(next));
  };

  const isBelowBar = targetWeight < barWeight;

  const visualAriaLabel =
    perSide.length > 0
      ? `Barbell loaded with ${barWeight} ${unitLabel} bar and ${perSide
          .map((p) => `${p.count} × ${p.weight} ${unitLabel}`)
          .join(', ')} per side, totaling ${achievedTotal} ${unitLabel}`
      : `Empty ${barWeight} ${unitLabel} barbell with no plates loaded`;

  return (
    <ModalDialog open={open} title="Plate Calculator" onClose={onClose}>
      <div class="plate-calc">
        {exerciseName && <p class="dialog-message plate-calc-exercise">{exerciseName}</p>}

        <div class="plate-calc-controls">
          <div class="field-group">
            <label htmlFor={inputId}>Target weight ({unitLabel})</label>
            <div class="plate-target-row">
              <button
                type="button"
                class="btn btn-secondary btn-sm plate-step-btn"
                onClick={() => handleAdjustTarget(-step)}
                aria-label={`Decrease target weight by ${step} ${unitLabel}`}
              >
                −{step}
              </button>
              <input
                id={inputId}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                class="text-input plate-target-input"
                value={targetInput}
                onInput={(e) => setTargetInput((e.currentTarget as HTMLInputElement).value)}
              />
              <button
                type="button"
                class="btn btn-secondary btn-sm plate-step-btn"
                onClick={() => handleAdjustTarget(step)}
                aria-label={`Increase target weight by ${step} ${unitLabel}`}
              >
                +{step}
              </button>
            </div>
          </div>

          <div class="field-group">
            <span class="field-label-text">Barbell weight</span>
            <div class="plate-bar-options" role="group" aria-label="Barbell weight">
              {barOptions.map((option) => (
                <button
                  key={option}
                  type="button"
                  class={`chip ${barWeight === option ? 'chip-active' : ''}`}
                  aria-pressed={barWeight === option}
                  onClick={() => setBarWeight(option)}
                >
                  {option} {unitLabel}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div class="plate-bar-visual" role="img" aria-label={visualAriaLabel}>
          <div class="plate-side plate-side-left" aria-hidden="true">
            {[...expandedPlates].reverse().map((weight, index) => (
              <span
                key={`left-${index}-${weight}`}
                class={`plate-chip ${getPlateSizeClass(weight, unit)}`}
                data-plate={weight}
              >
                {weight}
              </span>
            ))}
          </div>
          <div class="plate-bar-shaft" aria-hidden="true">
            <span class="plate-bar-weight-label">
              {barWeight} {unitLabel}
            </span>
          </div>
          <div class="plate-side plate-side-right" aria-hidden="true">
            {expandedPlates.map((weight, index) => (
              <span
                key={`right-${index}-${weight}`}
                class={`plate-chip ${getPlateSizeClass(weight, unit)}`}
                data-plate={weight}
              >
                {weight}
              </span>
            ))}
          </div>
        </div>

        <div class="plate-summary">
          <div class="plate-summary-row">
            <span class="plate-summary-label">Per side</span>
            <span class="plate-summary-value">
              {perSide.length > 0 ? (
                perSide.map((plate) => `${plate.count} × ${plate.weight} ${unitLabel}`).join(' + ')
              ) : (
                'No plates needed'
              )}
            </span>
          </div>
          <div class="plate-summary-row">
            <span class="plate-summary-label">Load per side</span>
            <span class="plate-summary-value">
              {perSideTotal} {unitLabel}
            </span>
          </div>
          <div class="plate-summary-row plate-summary-total">
            <span class="plate-summary-label">Achieved total</span>
            <span class="plate-summary-value">
              <strong>
                {achievedTotal} {unitLabel}
              </strong>
            </span>
          </div>
        </div>

        {isBelowBar && (
          <p class="plate-note" role="status">
            Target weight ({targetWeight} {unitLabel}) is lighter than the {barWeight} {unitLabel}{' '}
            bar. Start with the empty bar or switch to the lighter bar option.
          </p>
        )}

        {!isBelowBar && remainder > 0 && (
          <p class="plate-note" role="status">
            Closest match is {achievedTotal} {unitLabel} ({remainder} {unitLabel} short of{' '}
            {targetWeight} {unitLabel} using available plates).
          </p>
        )}

        <div class="dialog-actions plate-calc-actions">
          {onApplyWeight ? (
            <>
              <button type="button" class="btn btn-secondary" onClick={onClose}>
                Done
              </button>
              <button
                type="button"
                class="btn btn-primary"
                onClick={() => {
                  onApplyWeight(toKg(achievedTotal, unit));
                  onClose();
                }}
              >
                Apply Weight
              </button>
            </>
          ) : (
            <button type="button" class="btn btn-primary" onClick={onClose}>
              Done
            </button>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
