/**
 * Money Map — Recommendation & Priority Engines
 * ------------------------------------------------------------------
 * Answers the North Star question: "What is the ONE thing this student should
 * focus on next?" — grounded in their actual Money Map state, not generic
 * advice.
 *
 * Flow, every time important data changes:
 *   1. Identify the biggest constraint (weakest dimension)
 *   2. Find the highest-impact reachable milestones
 *   3. Turn each into a concrete, quantified action
 *   4. Rank actions by a transparent priority score
 *   5. Return the top action + the ranked list
 */

import type {
  DimensionScore,
  EvaluatedMilestone,
  MoneyMap,
  RecommendedAction,
  ScoreDimension,
} from "../domain/types.js";
import type { MilestoneEvaluation } from "./milestoneEngine.js";
import { clamp, emergencyFundTarget, monthlySurplus, safeDiv } from "./finance.js";

/**
 * Produce a concrete "do this now" plan string for a milestone. Dollar goals
 * get a realistic weekly savings plan derived from the student's surplus;
 * everything else gets a clear next step so no recommendation is vague.
 */
function describePlan(map: MoneyMap, m: EvaluatedMilestone): string {
  const def = m.definition;
  // Convert the remaining gap into dollars where the metric is money.
  let dollarsRemaining = 0;
  if (def.metric === "savings" || def.metric === "emergency_fund_amount") {
    dollarsRemaining = Math.max(0, def.target - m.current);
  } else if (def.metric === "emergency_fund_ratio") {
    const target = emergencyFundTarget(map);
    dollarsRemaining = Math.max(0, (def.target - m.current) * target);
  } else if (def.metric === "asset_position" || def.metric === "business_revenue") {
    dollarsRemaining = Math.max(0, def.target - m.current);
  }

  if (dollarsRemaining > 0) {
    const surplus = Math.max(0, monthlySurplus(map));
    const weeklyCapacity = (surplus / 4.33) * 0.75; // save ~75% of surplus
    const perWeek =
      weeklyCapacity > 0 ? Math.min(weeklyCapacity, dollarsRemaining) : dollarsRemaining / 8;
    const weeks = Math.max(1, Math.ceil(safeDiv(dollarsRemaining, perWeek, 8)));
    const verb = def.category === "asset" ? "Set aside" : "Save";
    return `${verb} about $${Math.round(perWeek)}/week for the next ${weeks} week(s).`;
  }

  switch (def.metric) {
    case "checkin_streak_weeks":
      return `Complete a weekly check-in — ${Math.max(1, def.target - m.current)} more in a row to hit this.`;
    case "budget_created":
      return "Build your first simple budget this week.";
    case "certifications_completed":
      return "Enroll in and complete your next certification.";
    case "courses_completed":
      return "Finish the recommended lesson to keep momentum.";
    case "assets_purchased":
      return "Save toward and purchase your required tools.";
    case "hourly_wage":
      return `Aim to reach $${def.target}/hr through certifications or a raise.`;
    case "monthly_income":
      return `Grow monthly income toward $${def.target.toLocaleString()} via raises or new work.`;
    case "debt":
      return `Put your weekly surplus toward paying down debt to $${def.target.toLocaleString()}.`;
    case "map_completed":
      return "Finish your Money Map assessment.";
    default:
      return def.description;
  }
}

/** The weakest scoring dimension — the student's biggest constraint. */
export function biggestConstraint(map: MoneyMap): DimensionScore {
  const dims = Object.values(map.scorecard.dimensions);
  return dims.reduce((weakest, d) => (d.score < weakest.score ? d : weakest), dims[0]!);
}

/**
 * Priority factors for a candidate action. Each is in [0, 1]; the weighted sum
 * becomes the action's priority score. Weights are visible so the ranking is
 * explainable.
 */
export interface PriorityFactors {
  financialRisk: number; // how much financial danger this addresses
  careerImpact: number;
  incomeImpact: number;
  goalProximity: number; // how close the linked milestone is to done
  urgency: number; // deadlines / overdue
  expectedBenefit: number; // expected progress delta
  easiness: number; // inverse of difficulty
}

export const PRIORITY_WEIGHTS: Record<keyof PriorityFactors, number> = {
  financialRisk: 0.24,
  careerImpact: 0.12,
  incomeImpact: 0.16,
  goalProximity: 0.16,
  urgency: 0.12,
  expectedBenefit: 0.14,
  easiness: 0.06,
};

export function priorityScore(f: PriorityFactors): number {
  return (
    (Object.keys(PRIORITY_WEIGHTS) as (keyof PriorityFactors)[]).reduce(
      (sum, k) => sum + clamp(f[k], 0, 1) * PRIORITY_WEIGHTS[k],
      0,
    ) * 100
  );
}

/** Map a milestone category to which dimension it most improves. */
const CATEGORY_DIMENSION: Record<string, ScoreDimension> = {
  foundation: "consistency",
  stability: "financial_stability",
  career: "income_power",
  asset: "asset_readiness",
  growth: "income_power",
  business: "business_readiness",
  wealth: "financial_stability",
};

/**
 * Turn an evaluated milestone into a concrete recommended action, including a
 * quantified plan where we can compute one (e.g. weekly savings needed).
 */
function actionForMilestone(
  map: MoneyMap,
  m: EvaluatedMilestone,
  constraint: DimensionScore,
): RecommendedAction {
  const def = m.definition;
  const targetDimension = CATEGORY_DIMENSION[def.category] ?? "financial_stability";
  const addressesConstraint = targetDimension === constraint.dimension;

  let why = def.description;

  // For dollar-savings milestones, tighten the "why" toward the constraint.
  const isSavingsGoal =
    def.metric === "savings" ||
    def.metric === "emergency_fund_amount" ||
    def.metric === "emergency_fund_ratio";
  if (isSavingsGoal && constraint.dimension === "financial_stability") {
    why = "Your emergency fund is currently your largest financial-stability gap.";
  }

  // Every recommendation carries a concrete, do-this-now plan.
  const detail = describePlan(map, m);

  // Expected progress: closing the remaining gap in a reasonable horizon.
  const expectedProgress = clamp(1 - m.progress, 0, 1);

  const factors: PriorityFactors = {
    financialRisk: def.category === "stability" || def.category === "foundation" ? 0.9 : 0.4,
    careerImpact: def.category === "career" ? 0.9 : 0.3,
    incomeImpact: def.category === "career" || def.category === "growth" ? 0.85 : 0.3,
    goalProximity: m.progress, // closer = higher
    urgency: m.overdue ? 1 : m.deadline ? 0.6 : 0.3,
    expectedBenefit: expectedProgress,
    easiness: isSavingsGoal ? 0.6 : 0.5,
  };
  // Boost anything that directly addresses the biggest constraint.
  if (addressesConstraint) {
    factors.financialRisk = clamp(factors.financialRisk + 0.15, 0, 1);
    factors.expectedBenefit = clamp(factors.expectedBenefit + 0.1, 0, 1);
  }

  return {
    id: `action.${def.id}`,
    title: def.title,
    why,
    milestoneId: def.id,
    expectedProgress,
    priority: priorityScore(factors),
    detail,
  };
}

export interface RecommendationResult {
  /** Ranked list of recommended actions (highest priority first). */
  actions: RecommendedAction[];
  /** The single highest-priority action — the "do this next" answer. */
  top?: RecommendedAction;
  constraint: DimensionScore;
  onTrack: boolean;
}

/**
 * Generate recommendations for a Money Map. `milestones` is the pre-computed
 * evaluation so we don't recompute it.
 */
export function generateRecommendations(
  map: MoneyMap,
  milestones: MilestoneEvaluation,
): RecommendationResult {
  const constraint = biggestConstraint(map);

  // Candidate milestones: the current + next few incomplete ones.
  const candidates: EvaluatedMilestone[] = [];
  if (milestones.current) candidates.push(milestones.current);
  for (const m of milestones.all) {
    if (m.completed) continue;
    if (candidates.some((c) => c.definition.id === m.definition.id)) continue;
    candidates.push(m);
    if (candidates.length >= 5) break;
  }

  const actions = candidates
    .map((m) => actionForMilestone(map, m, constraint))
    .sort((a, b) => b.priority - a.priority);

  // On track if no milestone is overdue and the biggest constraint isn't dire.
  const onTrack = milestones.overdue.length === 0 && constraint.score >= 35;

  return { actions, top: actions[0], constraint, onTrack };
}
