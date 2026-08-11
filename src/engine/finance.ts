/**
 * Money Map — Financial Helpers
 * ------------------------------------------------------------------
 * Small, pure calculations shared across the engine. Keeping them in one place
 * means "what is an emergency-fund target" is defined exactly once.
 */

import type { MoneyMap, Money, Ratio } from "../domain/types.js";

/** Clamp a number into [min, max]. */
export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Clamp into [0, 1]. */
export function ratio(n: number): Ratio {
  return clamp(n, 0, 1);
}

/** Clamp into [0, 100]. */
export function score(n: number): number {
  return clamp(n, 0, 100);
}

/** Safe division that returns `fallback` instead of NaN/Infinity. */
export function safeDiv(a: number, b: number, fallback = 0): number {
  if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return fallback;
  return a / b;
}

/** The student's target emergency fund in dollars. */
export function emergencyFundTarget(map: MoneyMap): Money {
  const months = map.goals.emergencyFundMonths || 3;
  return map.currentPosition.currentExpenses * months;
}

/** How many months of essential expenses the student currently has saved. */
export function monthsOfExpensesSaved(map: MoneyMap): number {
  return safeDiv(map.currentPosition.currentSavings, map.currentPosition.currentExpenses, 0);
}

/** Emergency-fund progress toward target, [0, 1]. */
export function emergencyFundRatio(map: MoneyMap): Ratio {
  const target = emergencyFundTarget(map);
  return ratio(safeDiv(map.currentPosition.currentSavings, target, 0));
}

/** Monthly cash left after essential expenses (can be negative). */
export function monthlySurplus(map: MoneyMap): Money {
  return map.currentPosition.currentIncome - map.currentPosition.currentExpenses;
}

/** Debt as a share of monthly income (lower is healthier). */
export function debtToIncome(map: MoneyMap): number {
  return safeDiv(map.currentPosition.currentDebt, map.currentPosition.currentIncome, 0);
}

/** Essential expenses as a share of income (lower is healthier). */
export function expenseRatio(map: MoneyMap): number {
  return safeDiv(map.currentPosition.currentExpenses, map.currentPosition.currentIncome, 1);
}
