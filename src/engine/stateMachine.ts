/**
 * Money Map — State Machine
 * ------------------------------------------------------------------
 * The lifecycle state is DERIVED from the student's real data, not stored as a
 * position on a fixed track. `determineState` evaluates ordered rules from the
 * most advanced state down; the first rule that matches wins. This lets
 * different students legitimately take different paths.
 *
 * `MONEY_MAP_STATES` still encodes a canonical ordering so we can reason about
 * "forward" vs "backward" movement and guard against nonsensical jumps, but the
 * ordering is advisory — the data decides.
 */

import type { MoneyMap, MoneyMapState } from "../domain/types.js";
import { emergencyFundTarget, monthsOfExpensesSaved } from "./finance.js";

/** Canonical ordering, least to most advanced. Advisory only. */
export const MONEY_MAP_STATES: MoneyMapState[] = [
  "onboarding",
  "baseline_created",
  "foundation",
  "stabilizing",
  "building",
  "accelerating",
  "asset_acquisition",
  "income_growth",
  "business_ready",
  "wealth_building",
];

export function stateRank(state: MoneyMapState): number {
  return MONEY_MAP_STATES.indexOf(state);
}

interface StateRule {
  state: MoneyMapState;
  /** Returns true when the map qualifies for this state. */
  when: (map: MoneyMap) => boolean;
}

/**
 * Rules are evaluated top-down (most advanced first). Each `when` should be a
 * pure predicate over the student's data. A student "is" the highest state
 * they qualify for.
 */
const STATE_RULES: StateRule[] = [
  {
    state: "wealth_building",
    when: (m) => {
      const efTarget = emergencyFundTarget(m);
      const efComplete = efTarget > 0 && m.currentPosition.currentSavings >= efTarget;
      return efComplete && m.currentPosition.currentDebt <= m.goals.targetDebt;
    },
  },
  {
    state: "business_ready",
    when: (m) =>
      m.signals.businessMonthlyRevenue > 0 ||
      m.identity.careerStage === "business_owner",
  },
  {
    state: "income_growth",
    when: (m) =>
      // Meaningfully above baseline income AND with a stability cushion.
      m.currentPosition.currentIncome > m.startingPoint.startingIncome * 1.1 &&
      monthsOfExpensesSaved(m) >= 1,
  },
  {
    state: "asset_acquisition",
    when: (m) =>
      // Has a starter cushion and is now investing in productive assets.
      monthsOfExpensesSaved(m) >= 1 &&
      (m.signals.assetsPurchased > 0 || m.currentPosition.currentSavings >= 2000),
  },
  {
    state: "accelerating",
    when: (m) =>
      // Emergency fund past the $1k / one-month mark and actively progressing.
      m.currentPosition.currentSavings >= 1000 &&
      m.signals.checkinStreakWeeks >= 4,
  },
  {
    state: "building",
    when: (m) => m.currentPosition.currentSavings >= 500,
  },
  {
    state: "stabilizing",
    when: (m) =>
      m.currentPosition.currentSavings >= 100 || m.signals.budgetCreated,
  },
  {
    state: "foundation",
    when: (m) => m.signals.monthsTracked > 0 || m.signals.checkinStreakWeeks > 0,
  },
  {
    state: "baseline_created",
    when: (m) => Boolean(m.startingPoint.assessmentDate),
  },
];

/**
 * Determine the appropriate state purely from the map's data.
 * Falls back to "onboarding" if nothing else matches.
 */
export function determineState(map: MoneyMap): MoneyMapState {
  for (const rule of STATE_RULES) {
    if (rule.when(map)) return rule.state;
  }
  return "onboarding";
}

/** True when `to` is more advanced than `from`. */
export function isAdvancement(from: MoneyMapState, to: MoneyMapState): boolean {
  return stateRank(to) > stateRank(from);
}
