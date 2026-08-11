/**
 * Money Map — Snapshot & Timeline
 * ------------------------------------------------------------------
 * Turns the live Money Map into two shareable, human-facing artifacts:
 *
 *  - Snapshot: the "MY MONEY MAP" card (income, savings, emergency fund %,
 *    career %, overall %, current milestone, next action). This can eventually
 *    become a recruiting / employer / community artifact.
 *  - Timeline: the adaptive START -> CURRENT -> NEXT -> ... path built from the
 *    student's real goals and milestones.
 *
 * Both are pure projections of the map — no side effects.
 */

import type { EvaluatedMilestone, MoneyMap } from "../domain/types.js";
import type { MilestoneEvaluation } from "./milestoneEngine.js";
import { emergencyFundRatio } from "./finance.js";

export interface MoneyMapSnapshot {
  trade: string;
  careerStage: string;
  currentIncome: number;
  hourlyWage?: number;
  savings: number;
  emergencyFundPercent: number;
  careerPercent: number;
  overallPercent: number;
  currentMilestone?: string;
  nextAction?: string;
  target?: string;
  state: MoneyMap["state"];
  generatedAt: string;
}

export function buildSnapshot(map: MoneyMap, now: Date = new Date()): MoneyMapSnapshot {
  return {
    trade: map.identity.trade,
    careerStage: map.identity.careerStage,
    currentIncome: map.currentPosition.currentIncome,
    hourlyWage: map.currentPosition.hourlyWage,
    savings: map.currentPosition.currentSavings,
    emergencyFundPercent: Math.round(emergencyFundRatio(map) * 100),
    careerPercent: Math.round(map.progress.careerProgress * 100),
    overallPercent: Math.round(map.scorecard.overall),
    currentMilestone: map.currentMilestone?.definition.title,
    nextAction: map.recommendedAction?.detail ?? map.recommendedAction?.title,
    target: map.nextMilestone
      ? `${map.nextMilestone.definition.title}`
      : undefined,
    state: map.state,
    generatedAt: now.toISOString(),
  };
}

export interface TimelineStep {
  label: "START" | "CURRENT" | "NEXT" | "THEN";
  title: string;
  detail?: string;
  done: boolean;
}

/**
 * Build the adaptive timeline: the fixed START and CURRENT pins, then the
 * upcoming incomplete milestones in order. It adapts to the student's actual
 * goals because it is built from their milestone evaluation.
 */
export function buildTimeline(
  map: MoneyMap,
  milestones: MilestoneEvaluation,
): TimelineStep[] {
  const steps: TimelineStep[] = [];

  steps.push({
    label: "START",
    title: `${map.identity.trade} student`,
    detail: `$${map.startingPoint.startingIncome.toLocaleString()}/mo, $${map.startingPoint.startingSavings.toLocaleString()} saved`,
    done: true,
  });

  const wage = map.currentPosition.hourlyWage;
  steps.push({
    label: "CURRENT",
    title: wage != null ? `$${wage}/hr` : `$${map.currentPosition.currentIncome.toLocaleString()}/mo`,
    detail: `$${map.currentPosition.currentSavings.toLocaleString()} saved`,
    done: false,
  });

  const upcoming: EvaluatedMilestone[] = milestones.all
    .filter((m) => !m.completed)
    .slice(0, 6);

  upcoming.forEach((m, i) => {
    steps.push({
      label: i === 0 ? "NEXT" : "THEN",
      title: m.definition.title,
      detail: `${Math.round(m.progress * 100)}% there`,
      done: false,
    });
  });

  return steps;
}
