/**
 * Money Map — Scoring Engine
 * ------------------------------------------------------------------
 * Produces a transparent, multi-dimensional scorecard. A student is never
 * reduced to one arbitrary number: every dimension exposes the factors that
 * built it, each with its own score, weight, and plain-language explanation.
 *
 * This is NOT a credit, underwriting, or official financial score, and the
 * product surfaces must always say so (see contracts/ui.ts SCORE_DISCLAIMER).
 */

import type {
  CreditStatus,
  DimensionScore,
  MoneyMap,
  Scorecard,
  ScoreDimension,
  ScoreFactor,
} from "../domain/types.js";
import {
  clamp,
  debtToIncome,
  emergencyFundRatio,
  expenseRatio,
  monthsOfExpensesSaved,
  ratio,
  safeDiv,
  score,
} from "./finance.js";

/** Weights used to roll dimensions up into the overall score (sum to 1). */
export const DIMENSION_WEIGHTS: Record<ScoreDimension, number> = {
  financial_stability: 0.28,
  income_power: 0.22,
  credit_readiness: 0.12,
  asset_readiness: 0.1,
  business_readiness: 0.08,
  consistency: 0.2,
};

const CREDIT_STATUS_SCORE: Record<CreditStatus, number> = {
  unknown: 10,
  none: 20,
  building: 45,
  fair: 60,
  good: 80,
  excellent: 95,
};

/** Build a factor, clamping its score and normalizing later. */
function factor(
  key: string,
  label: string,
  rawScore: number,
  weight: number,
  explanation: string,
): ScoreFactor {
  return { key, label, score: score(rawScore), weight, explanation };
}

/** Weighted-average a set of factors into a single 0–100 dimension score. */
function rollup(factors: ScoreFactor[]): number {
  const totalWeight = factors.reduce((sum, f) => sum + f.weight, 0);
  if (totalWeight === 0) return 0;
  const weighted = factors.reduce((sum, f) => sum + f.score * f.weight, 0);
  return score(weighted / totalWeight);
}

// ------------------------------------------------------------------
// Dimension calculators
// ------------------------------------------------------------------

function financialStability(map: MoneyMap): DimensionScore {
  const efRatio = emergencyFundRatio(map);
  const monthsSaved = monthsOfExpensesSaved(map);
  const dti = debtToIncome(map);
  const eRatio = expenseRatio(map);

  const factors: ScoreFactor[] = [
    factor(
      "emergency_fund",
      "Emergency fund",
      efRatio * 100,
      0.35,
      `You have ${(efRatio * 100).toFixed(0)}% of your emergency-fund target saved.`,
    ),
    factor(
      "cash_reserves",
      "Cash reserves",
      clamp((monthsSaved / 3) * 100, 0, 100),
      0.25,
      `You hold about ${monthsSaved.toFixed(1)} months of expenses in savings.`,
    ),
    factor(
      "expense_control",
      "Expense control",
      // 50% of income on essentials -> 100; 100%+ -> 0.
      clamp((1 - eRatio) * 200, 0, 100),
      0.2,
      `Essential expenses take about ${(eRatio * 100).toFixed(0)}% of your income.`,
    ),
    factor(
      "debt_burden",
      "Debt burden",
      // DTI of 0 -> 100; DTI of 6 months income -> 0.
      clamp(100 - dti * 16.7, 0, 100),
      0.2,
      dti === 0
        ? "You carry no tracked debt."
        : `Your debt is about ${dti.toFixed(1)}x your monthly income.`,
    ),
  ];

  return { dimension: "financial_stability", score: rollup(factors), factors };
}

function incomePower(map: MoneyMap): DimensionScore {
  const { currentIncome, hourlyWage } = map.currentPosition;
  const { startingIncome } = map.startingPoint;
  const { targetIncome } = map.goals;

  const towardTarget = ratio(
    safeDiv(currentIncome - startingIncome, Math.max(1, targetIncome - startingIncome), 0),
  );
  const growth = ratio(safeDiv(currentIncome - startingIncome, Math.max(1, startingIncome), 0));

  const factors: ScoreFactor[] = [
    factor(
      "income_level",
      "Income level",
      // $6,250/mo ($75k/yr) treated as a strong benchmark.
      clamp((currentIncome / 6250) * 100, 0, 100),
      0.35,
      `Your current income is $${currentIncome.toLocaleString()}/mo.`,
    ),
    factor(
      "income_growth",
      "Income growth",
      growth * 100,
      0.25,
      startingIncome > 0
        ? `Income is up ${(growth * 100).toFixed(0)}% since your baseline.`
        : "No baseline income recorded yet.",
    ),
    factor(
      "toward_target",
      "Progress to income goal",
      towardTarget * 100,
      0.2,
      `You're ${(towardTarget * 100).toFixed(0)}% of the way to your income goal.`,
    ),
    factor(
      "certifications",
      "Certifications",
      clamp(map.signals.certificationsCompleted * 34, 0, 100),
      0.2,
      `You've completed ${map.signals.certificationsCompleted} certification(s).`,
    ),
  ];
  // Nudge for those tracking hourly wage progress explicitly.
  if (hourlyWage != null) {
    factors[0]!.explanation += ` (~$${hourlyWage}/hr)`;
  }

  return { dimension: "income_power", score: rollup(factors), factors };
}

function creditReadiness(map: MoneyMap): DimensionScore {
  const statusScore = CREDIT_STATUS_SCORE[map.currentPosition.currentCreditStatus];
  const actions = map.signals.creditActionsCompleted;

  const factors: ScoreFactor[] = [
    factor(
      "credit_standing",
      "Credit standing",
      statusScore,
      0.5,
      `Your credit standing is "${map.currentPosition.currentCreditStatus}".`,
    ),
    factor(
      "credit_actions",
      "Credit-building actions",
      clamp(actions * 20, 0, 100),
      0.5,
      `You've completed ${actions} credit-building action(s).`,
    ),
  ];

  return { dimension: "credit_readiness", score: rollup(factors), factors };
}

function assetReadiness(map: MoneyMap): DimensionScore {
  const assetPos = map.currentPosition.currentSavings + map.startingPoint.startingAssetPosition;
  const purchased = map.signals.assetsPurchased;

  const factors: ScoreFactor[] = [
    factor(
      "productive_assets",
      "Productive assets acquired",
      clamp(purchased * 25, 0, 100),
      0.5,
      `You've acquired ${purchased} productive asset(s), e.g. tools or equipment.`,
    ),
    factor(
      "asset_position",
      "Asset position",
      clamp((assetPos / 5000) * 100, 0, 100),
      0.5,
      `Your combined asset position is about $${Math.round(assetPos).toLocaleString()}.`,
    ),
  ];

  return { dimension: "asset_readiness", score: rollup(factors), factors };
}

function businessReadiness(map: MoneyMap): DimensionScore {
  const revenue = map.signals.businessMonthlyRevenue;
  const stability = financialStability(map).score;
  const income = incomePower(map).score;

  const factors: ScoreFactor[] = [
    factor(
      "skill_and_knowledge",
      "Skill & knowledge",
      clamp(
        map.signals.certificationsCompleted * 25 + map.signals.coursesCompleted * 8,
        0,
        100,
      ),
      0.35,
      `Based on ${map.signals.certificationsCompleted} certification(s) and ${map.signals.coursesCompleted} course(s).`,
    ),
    factor(
      "financial_footing",
      "Financial footing",
      (stability + income) / 2,
      0.35,
      "A business needs stable personal finances behind it.",
    ),
    factor(
      "revenue_traction",
      "Revenue traction",
      clamp((revenue / 1000) * 100, 0, 100),
      0.3,
      revenue > 0
        ? `You're generating about $${revenue.toLocaleString()}/mo in side revenue.`
        : "No side revenue recorded yet.",
    ),
  ];

  return { dimension: "business_readiness", score: rollup(factors), factors };
}

function consistency(map: MoneyMap): DimensionScore {
  const factors: ScoreFactor[] = [
    factor(
      "checkin_streak",
      "Weekly check-ins",
      clamp((map.signals.checkinStreakWeeks / 8) * 100, 0, 100),
      0.4,
      `You're on a ${map.signals.checkinStreakWeeks}-week check-in streak.`,
    ),
    factor(
      "goal_completion",
      "Goal completion",
      clamp(map.signals.goalsCompleted * 20, 0, 100),
      0.25,
      `You've completed ${map.signals.goalsCompleted} goal(s).`,
    ),
    factor(
      "learning_activity",
      "Learning activity",
      clamp(map.signals.coursesCompleted * 15, 0, 100),
      0.2,
      `You've completed ${map.signals.coursesCompleted} lesson(s)/course(s).`,
    ),
    factor(
      "tracking_history",
      "Tracking history",
      clamp((map.signals.monthsTracked / 6) * 100, 0, 100),
      0.15,
      `You've tracked your finances across ${map.signals.monthsTracked} period(s).`,
    ),
  ];

  return { dimension: "consistency", score: rollup(factors), factors };
}

// ------------------------------------------------------------------
// Public API
// ------------------------------------------------------------------

/**
 * Compute the full transparent scorecard for a Money Map. Pure function of the
 * map's inputs; the caller decides when to persist the result.
 */
export function computeScorecard(map: MoneyMap, now: Date = new Date()): Scorecard {
  const dimensions: Record<ScoreDimension, DimensionScore> = {
    financial_stability: financialStability(map),
    income_power: incomePower(map),
    credit_readiness: creditReadiness(map),
    asset_readiness: assetReadiness(map),
    business_readiness: businessReadiness(map),
    consistency: consistency(map),
  };

  const overall = score(
    (Object.keys(dimensions) as ScoreDimension[]).reduce(
      (sum, dim) => sum + dimensions[dim].score * DIMENSION_WEIGHTS[dim],
      0,
    ),
  );

  return {
    overall,
    dimensions,
    weights: { ...DIMENSION_WEIGHTS },
    computedAt: now.toISOString(),
  };
}
