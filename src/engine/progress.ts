/**
 * Money Map — Progress Calculation
 * ------------------------------------------------------------------
 * Rolls the scorecard and milestone evaluation up into the high-level progress
 * ratios shown on the dashboard and in the snapshot. Progress answers "are
 * they moving?" across each pillar of the journey.
 */

import type { MoneyMap, ProgressSummary } from "../domain/types.js";
import type { MilestoneEvaluation } from "./milestoneEngine.js";
import { emergencyFundRatio, ratio, safeDiv } from "./finance.js";

export function computeProgress(
  map: MoneyMap,
  milestones: MilestoneEvaluation,
): ProgressSummary {
  const s = map.scorecard;
  const cp = map.currentPosition;
  const g = map.goals;

  const savingsProgress = ratio(safeDiv(cp.currentSavings, g.targetSavings, 0));
  const creditProgress = ratio(s.dimensions.credit_readiness.score / 100);
  const assetProgress = ratio(s.dimensions.asset_readiness.score / 100);
  const careerProgress = ratio(s.dimensions.income_power.score / 100);
  const financialProgress = ratio(s.dimensions.financial_stability.score / 100);

  // Overall milestone-completion progress, a concrete "how far along" signal.
  const totalMilestones = milestones.all.length;
  const doneMilestones = milestones.completed.length;
  const milestoneProgress = ratio(safeDiv(doneMilestones, totalMilestones, 0));

  // Overall progress blends milestone completion with the overall score.
  const overallProgress = ratio(milestoneProgress * 0.6 + (s.overall / 100) * 0.4);

  return {
    overallProgress,
    financialProgress,
    careerProgress,
    savingsProgress,
    creditProgress,
    assetProgress,
    consistencyScore: s.dimensions.consistency.score,
  };
}

/** Convenience: emergency-fund progress ratio, used by UI contracts. */
export function emergencyFundProgress(map: MoneyMap): number {
  return emergencyFundRatio(map);
}
