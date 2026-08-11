/**
 * Money Map — Milestone Engine
 * ------------------------------------------------------------------
 * Evaluates a milestone catalog against a student's current Money Map to
 * determine what's done, what's in progress, and what comes next.
 *
 * The engine is catalog-agnostic: it resolves each definition's declared
 * `metric` against the map, computes progress, and orders results. Because the
 * catalog is data, admins can reshape the journey without code changes.
 */

import type {
  EvaluatedMilestone,
  MilestoneDefinition,
  MilestoneMetric,
  MoneyMap,
} from "../domain/types.js";
import { emergencyFundRatio, emergencyFundTarget, ratio, safeDiv } from "./finance.js";

/** Resolve the current numeric value of a milestone metric for a map. */
export function resolveMetric(map: MoneyMap, metric: MilestoneMetric): number {
  const cp = map.currentPosition;
  const s = map.signals;
  switch (metric) {
    case "savings":
      return cp.currentSavings;
    case "emergency_fund_amount":
      return Math.min(cp.currentSavings, emergencyFundTarget(map) || cp.currentSavings);
    case "emergency_fund_ratio":
      return emergencyFundRatio(map);
    case "monthly_income":
      return cp.currentIncome;
    case "hourly_wage":
      return cp.hourlyWage ?? 0;
    case "debt":
      return cp.currentDebt;
    case "asset_position":
      return cp.currentSavings + map.startingPoint.startingAssetPosition;
    case "certifications_completed":
      return s.certificationsCompleted;
    case "courses_completed":
      return s.coursesCompleted;
    case "assets_purchased":
      return s.assetsPurchased;
    case "checkin_streak_weeks":
      return s.checkinStreakWeeks;
    case "months_tracked":
      return s.monthsTracked;
    case "budget_created":
      return s.budgetCreated ? 1 : 0;
    case "business_revenue":
      return s.businessMonthlyRevenue;
    case "map_completed":
      return map.startingPoint.assessmentDate ? 1 : 0;
    default: {
      const _exhaustive: never = metric;
      return _exhaustive;
    }
  }
}

/**
 * Metrics where the goal is to REDUCE the value (e.g. debt). For these,
 * progress rises as the current value falls toward the target.
 */
const DESCENDING_METRICS: ReadonlySet<MilestoneMetric> = new Set(["debt"]);

function computeProgress(
  metric: MilestoneMetric,
  current: number,
  target: number,
  baseline: number,
): number {
  if (DESCENDING_METRICS.has(metric)) {
    // From baseline down to target. If already at/below target -> complete.
    if (current <= target) return 1;
    const span = baseline - target;
    if (span <= 0) return current <= target ? 1 : 0;
    return ratio(safeDiv(baseline - current, span, 0));
  }
  if (target <= 0) return current >= target ? 1 : 0;
  return ratio(safeDiv(current, target, 0));
}

/** Evaluate a single milestone definition against the map. */
export function evaluateMilestone(
  map: MoneyMap,
  def: MilestoneDefinition,
  now: Date = new Date(),
): EvaluatedMilestone {
  const current = resolveMetric(map, def.metric);

  // Baseline for descending metrics is the student's starting debt.
  const baseline = def.metric === "debt" ? map.startingPoint.startingDebt : 0;
  const progress = computeProgress(def.metric, current, def.target, baseline);
  const completed = progress >= 1;

  let deadline: string | undefined;
  let overdue = false;
  if (def.deadlineDays != null) {
    const start = new Date(map.startingPoint.assessmentDate).getTime();
    const due = new Date(start + def.deadlineDays * 86_400_000);
    deadline = due.toISOString().slice(0, 10);
    overdue = !completed && now.getTime() > due.getTime();
  }

  return { definition: def, current, target: def.target, progress, completed, deadline, overdue };
}

export interface MilestoneEvaluation {
  all: EvaluatedMilestone[];
  completed: EvaluatedMilestone[];
  /** The in-progress milestone with the most momentum — the "current" one. */
  current?: EvaluatedMilestone;
  /** The best next milestone to pursue after the current one. */
  next?: EvaluatedMilestone;
  overdue: EvaluatedMilestone[];
}

/**
 * Evaluate the whole catalog and pick the current & next milestones.
 *
 * "Current" = the incomplete, eligible milestone that is both important and
 * closest to done (so the student gets a quick, motivating win). "Next" = the
 * following incomplete milestone in catalog order.
 */
export function evaluateMilestones(
  map: MoneyMap,
  catalog: MilestoneDefinition[],
  now: Date = new Date(),
): MilestoneEvaluation {
  const eligible = catalog.filter(
    (d) => !d.eligibleStates || d.eligibleStates.length === 0 || d.eligibleStates.includes(map.state),
  );

  const all = eligible
    .map((d) => evaluateMilestone(map, d, now))
    .sort((a, b) => a.definition.order - b.definition.order);

  const completed = all.filter((m) => m.completed);
  const incomplete = all.filter((m) => !m.completed);
  const overdue = all.filter((m) => m.overdue);

  // Current: highest (weight * closeness) among incomplete milestones.
  let current: EvaluatedMilestone | undefined;
  let bestScore = -1;
  for (const m of incomplete) {
    const weight = m.definition.weight ?? 1;
    const closeness = m.progress; // already started counts for more
    const s = weight * (0.5 + closeness);
    if (s > bestScore) {
      bestScore = s;
      current = m;
    }
  }

  // Next: the incomplete milestone that comes after `current` in catalog order.
  let next: EvaluatedMilestone | undefined;
  if (current) {
    next = incomplete.find((m) => m.definition.order > current!.definition.order);
  } else {
    next = incomplete[0];
  }

  return { all, completed, current, next, overdue };
}
