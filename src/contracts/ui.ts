/**
 * Money Map — UI Data Contracts
 * ------------------------------------------------------------------
 * The stable shape the frontend consumes. The engine's internal types can
 * evolve; this contract is what the dashboard, coach, and snapshot views bind
 * to. `toDashboardView` projects a live Money Map into it.
 *
 * The North Star — "the ONE thing this student should focus on next" — is
 * surfaced as `focus`, meant to appear prominently on the dashboard.
 */

import type {
  EvaluatedMilestone,
  MoneyMap,
  ScoreDimension,
} from "../domain/types.js";
import type { MilestoneEvaluation } from "../engine/milestoneEngine.js";
import { buildSnapshot, buildTimeline, type MoneyMapSnapshot, type TimelineStep } from "../engine/snapshot.js";

/**
 * Required disclaimer. The Money Map score is a coaching signal, never an
 * official credit, underwriting, or financial score — surfaces must say so.
 */
export const SCORE_DISCLAIMER =
  "Your Money Map score is a coaching tool to help you see progress. It is not a credit score, underwriting decision, or official financial score.";

export interface DimensionView {
  dimension: ScoreDimension;
  label: string;
  score: number;
  factors: { label: string; score: number; explanation: string; weight: number }[];
}

export interface MilestoneView {
  id: string;
  title: string;
  category: string;
  progressPercent: number;
  completed: boolean;
  deadline?: string;
  overdue: boolean;
}

export interface FocusView {
  title: string;
  why: string;
  detail?: string;
  expectedProgressPercent: number;
  constraint: string;
  onTrack: boolean;
}

export interface DashboardView {
  mapId: string;
  studentId: string;
  state: MoneyMap["state"];
  overallScore: number;
  progressPercent: number;
  /** The prominent "do this next" card. */
  focus?: FocusView;
  currentMilestone?: MilestoneView;
  nextMilestone?: MilestoneView;
  dimensions: DimensionView[];
  timeline: TimelineStep[];
  snapshot: MoneyMapSnapshot;
  disclaimer: string;
  updatedAt: string;
}

const DIMENSION_LABELS: Record<ScoreDimension, string> = {
  financial_stability: "Financial Stability",
  income_power: "Income Power",
  credit_readiness: "Credit Readiness",
  asset_readiness: "Asset Readiness",
  business_readiness: "Business Readiness",
  consistency: "Consistency",
};

function toMilestoneView(m: EvaluatedMilestone): MilestoneView {
  return {
    id: m.definition.id,
    title: m.definition.title,
    category: m.definition.category,
    progressPercent: Math.round(m.progress * 100),
    completed: m.completed,
    deadline: m.deadline,
    overdue: m.overdue,
  };
}

/** Project a live Money Map (+ milestone evaluation) into the UI contract. */
export function toDashboardView(
  map: MoneyMap,
  milestones: MilestoneEvaluation,
  now: Date = new Date(),
): DashboardView {
  const dimensions: DimensionView[] = (
    Object.keys(map.scorecard.dimensions) as ScoreDimension[]
  ).map((d) => {
    const dim = map.scorecard.dimensions[d];
    return {
      dimension: d,
      label: DIMENSION_LABELS[d],
      score: Math.round(dim.score),
      factors: dim.factors.map((f) => ({
        label: f.label,
        score: Math.round(f.score),
        explanation: f.explanation,
        weight: f.weight,
      })),
    };
  });

  const focus: FocusView | undefined = map.recommendedAction
    ? {
        title: map.recommendedAction.title,
        why: map.recommendedAction.why,
        detail: map.recommendedAction.detail,
        expectedProgressPercent: Math.round(map.recommendedAction.expectedProgress * 100),
        constraint:
          DIMENSION_LABELS[
            Object.entries(map.scorecard.dimensions).sort(
              (a, b) => a[1].score - b[1].score,
            )[0]![0] as ScoreDimension
          ],
        onTrack: map.progress.overallProgress >= 0 && milestones.overdue.length === 0,
      }
    : undefined;

  return {
    mapId: map.id,
    studentId: map.identity.studentId,
    state: map.state,
    overallScore: Math.round(map.scorecard.overall),
    progressPercent: Math.round(map.progress.overallProgress * 100),
    focus,
    currentMilestone: map.currentMilestone ? toMilestoneView(map.currentMilestone) : undefined,
    nextMilestone: map.nextMilestone ? toMilestoneView(map.nextMilestone) : undefined,
    dimensions,
    timeline: buildTimeline(map, milestones),
    snapshot: buildSnapshot(map, now),
    disclaimer: SCORE_DISCLAIMER,
    updatedAt: map.updatedAt,
  };
}
