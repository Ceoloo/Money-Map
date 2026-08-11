/**
 * Money Map — AI Coach Context
 * ------------------------------------------------------------------
 * The AI Coach must never operate independently of the Money Map. Every
 * conversation should understand the student's current state, goals, milestone,
 * progress, recent actions, financial snapshot, career stage, and recommended
 * next action. This module produces that grounding context as a compact,
 * serializable object the Coach prompt can consume.
 */

import type { MoneyMap } from "../domain/types.js";
import { buildSnapshot } from "../engine/snapshot.js";

export interface CoachContext {
  studentId: string;
  trade: string;
  careerStage: string;
  state: MoneyMap["state"];
  overallScore: number;
  primaryGoal: string;
  currentMilestone?: string;
  currentMilestoneProgressPercent?: number;
  nextMilestone?: string;
  recommendedAction?: string;
  recommendedActionWhy?: string;
  financial: {
    monthlyIncome: number;
    hourlyWage?: number;
    savings: number;
    monthlyExpenses: number;
    debt: number;
    emergencyFundPercent: number;
    creditStatus: string;
  };
  weakestDimension: string;
  recentCompletedActions: string[];
}

/** Build the Money Map grounding context for the AI Coach. */
export function buildCoachContext(map: MoneyMap): CoachContext {
  const snap = buildSnapshot(map);
  const weakest = Object.entries(map.scorecard.dimensions).sort(
    (a, b) => a[1].score - b[1].score,
  )[0]![0];

  return {
    studentId: map.identity.studentId,
    trade: map.identity.trade,
    careerStage: map.identity.careerStage,
    state: map.state,
    overallScore: Math.round(map.scorecard.overall),
    primaryGoal: map.goals.primaryGoal,
    currentMilestone: map.currentMilestone?.definition.title,
    currentMilestoneProgressPercent: map.currentMilestone
      ? Math.round(map.currentMilestone.progress * 100)
      : undefined,
    nextMilestone: map.nextMilestone?.definition.title,
    recommendedAction: map.recommendedAction?.detail ?? map.recommendedAction?.title,
    recommendedActionWhy: map.recommendedAction?.why,
    financial: {
      monthlyIncome: map.currentPosition.currentIncome,
      hourlyWage: map.currentPosition.hourlyWage,
      savings: map.currentPosition.currentSavings,
      monthlyExpenses: map.currentPosition.currentExpenses,
      debt: map.currentPosition.currentDebt,
      emergencyFundPercent: snap.emergencyFundPercent,
      creditStatus: map.currentPosition.currentCreditStatus,
    },
    weakestDimension: weakest,
    recentCompletedActions: map.completedActions.slice(-5).map((a) => a.title),
  };
}
