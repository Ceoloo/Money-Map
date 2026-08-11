/**
 * Money Map — Orchestrator
 * ------------------------------------------------------------------
 * The Money Map is the orchestrator: other modules feed it events, and it owns
 * the single unified student record. This file wires the pieces together and
 * implements the canonical event pipeline.
 *
 * Everything here is a PURE transformation of `(map, event) -> { map, ... }`.
 * Persistence, notifications delivery, and transport are the caller's job (see
 * `src/service.ts` for the service boundary). That keeps the core testable and
 * portable across a server, an edge function, or a worker.
 */

import type {
  ActivitySignals,
  CompletedAction,
  CurrentPosition,
  MilestoneDefinition,
  MoneyMap,
  MoneyMapSeed,
} from "../domain/types.js";
import type { MoneyMapEvent } from "../domain/events.js";
import { DEFAULT_MILESTONES } from "../domain/milestones.js";
import { computeScorecard } from "./scoring.js";
import { determineState, isAdvancement } from "./stateMachine.js";
import { evaluateMilestones, type MilestoneEvaluation } from "./milestoneEngine.js";
import { generateRecommendations } from "./recommendation.js";
import { computeProgress } from "./progress.js";
import { emergencyFundRatio } from "./finance.js";

export interface EngineOptions {
  /** Milestone catalog to evaluate against. Defaults to the shipped catalog. */
  catalog?: MilestoneDefinition[];
  /** Injected clock, for deterministic tests. */
  now?: Date;
}

/** A zeroed scorecard used only as a placeholder before the first recalc. */
function emptyScorecard(nowIso: string): MoneyMap["scorecard"] {
  const dims = {} as MoneyMap["scorecard"]["dimensions"];
  const weights = {} as MoneyMap["scorecard"]["weights"];
  const names = [
    "financial_stability",
    "income_power",
    "credit_readiness",
    "asset_readiness",
    "business_readiness",
    "consistency",
  ] as const;
  for (const d of names) {
    dims[d] = { dimension: d, score: 0, factors: [] };
    weights[d] = 0;
  }
  return { overall: 0, dimensions: dims, weights, computedAt: nowIso };
}

const DEFAULT_SIGNALS: ActivitySignals = {
  certificationsCompleted: 0,
  coursesCompleted: 0,
  creditActionsCompleted: 0,
  assetsPurchased: 0,
  checkinStreakWeeks: 0,
  monthsTracked: 0,
  goalsCompleted: 0,
  budgetCreated: false,
  businessMonthlyRevenue: 0,
};

/**
 * A notification the engine wants delivered as a result of applying an event.
 * The caller decides how to deliver (push, email, in-app).
 */
export interface EngineNotification {
  kind:
    | "state_advanced"
    | "milestone_completed"
    | "new_recommendation"
    | "off_track"
    | "off_track_cleared";
  title: string;
  body: string;
}

export interface RecalcResult {
  map: MoneyMap;
  milestones: MilestoneEvaluation;
}

export interface ApplyEventResult {
  map: MoneyMap;
  milestones: MilestoneEvaluation;
  notifications: EngineNotification[];
  /** Milestones that became complete as a result of this event. */
  newlyCompletedMilestoneIds: string[];
}

// ------------------------------------------------------------------
// Creation
// ------------------------------------------------------------------

/** Open a new Money Map from a seed, deriving all computed fields. */
export function createMoneyMap(seed: MoneyMapSeed, opts: EngineOptions = {}): MoneyMap {
  const now = opts.now ?? new Date();
  const nowIso = now.toISOString();
  const sp = seed.startingPoint;

  const currentPosition: CurrentPosition = {
    currentIncome: seed.currentPosition?.currentIncome ?? sp.startingIncome,
    currentSavings: seed.currentPosition?.currentSavings ?? sp.startingSavings,
    currentDebt: seed.currentPosition?.currentDebt ?? sp.startingDebt,
    currentExpenses: seed.currentPosition?.currentExpenses ?? sp.startingExpenses,
    currentCreditStatus:
      seed.currentPosition?.currentCreditStatus ?? sp.startingCreditStatus,
    currentEmergencyFundProgress: 0,
    currentFinancialScore:
      seed.currentPosition?.currentFinancialScore ?? sp.startingFinancialScore,
    hourlyWage: seed.currentPosition?.hourlyWage,
    updatedAt: nowIso,
  };

  const base: MoneyMap = {
    id: seed.id,
    identity: seed.identity,
    startingPoint: sp,
    currentPosition,
    goals: seed.goals,
    signals: { ...DEFAULT_SIGNALS, ...seed.signals },
    // placeholders overwritten by recalc:
    state: "onboarding",
    scorecard: emptyScorecard(nowIso),
    recommendedActions: [],
    completedActions: [],
    progress: {
      overallProgress: 0,
      financialProgress: 0,
      careerProgress: 0,
      savingsProgress: 0,
      creditProgress: 0,
      assetProgress: 0,
      consistencyScore: 0,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
    version: 0,
  };

  return recalculate(base, opts).map;
}

// ------------------------------------------------------------------
// Recalculation (steps 2–6 of the pipeline)
// ------------------------------------------------------------------

/**
 * Recompute all derived fields of a Money Map from its inputs. Idempotent and
 * pure — calling it twice yields the same result.
 */
export function recalculate(map: MoneyMap, opts: EngineOptions = {}): RecalcResult {
  const now = opts.now ?? new Date();
  const catalog = opts.catalog ?? DEFAULT_MILESTONES;

  // 2. Recalculate the scorecard.
  const scorecard = computeScorecard(map, now);
  const efProgress = emergencyFundRatio(map);
  let next: MoneyMap = {
    ...map,
    scorecard,
    currentPosition: {
      ...map.currentPosition,
      currentEmergencyFundProgress: efProgress,
      currentFinancialScore: scorecard.dimensions.financial_stability.score,
    },
  };

  // 3. Determine current state from the fresh data.
  next = { ...next, state: determineState(next) };

  // 4. Evaluate milestones (uses the freshly-determined state for eligibility).
  const milestones = evaluateMilestones(next, catalog, now);

  // 5. Generate recommendations.
  const recs = generateRecommendations(next, milestones);

  // 6. Update progress.
  const progress = computeProgress(next, milestones);

  next = {
    ...next,
    currentMilestone: milestones.current,
    nextMilestone: milestones.next,
    recommendedAction: recs.top,
    recommendedActions: recs.actions,
    progress,
    updatedAt: now.toISOString(),
  };

  return { map: next, milestones };
}

// ------------------------------------------------------------------
// Event application (the full pipeline)
// ------------------------------------------------------------------

/**
 * Apply a single event to a Money Map and run the full pipeline. Returns the
 * new map plus any notifications the caller should deliver and record.
 */
export function applyEvent(
  map: MoneyMap,
  event: MoneyMapEvent,
  opts: EngineOptions = {},
): ApplyEventResult {
  const now = opts.now ?? new Date();

  // Snapshot pre-state so we can detect advancement / newly-completed items.
  const priorState = map.state;
  const priorCompleted = new Set(
    evaluateMilestones(map, opts.catalog ?? DEFAULT_MILESTONES, now).completed.map(
      (m) => m.definition.id,
    ),
  );
  const priorOnTrack = generateRecommendations(
    map,
    evaluateMilestones(map, opts.catalog ?? DEFAULT_MILESTONES, now),
  ).onTrack;

  // 1. Update the relevant domain data.
  const mutated = applyEventToData(map, event, now);

  // 2–6. Recalculate everything.
  const { map: recalced, milestones } = recalculate(
    { ...mutated, version: map.version + 1 },
    opts,
  );

  // 7. Derive notifications from what changed.
  const notifications: EngineNotification[] = [];
  const newlyCompleted = milestones.completed
    .map((m) => m.definition.id)
    .filter((id) => !priorCompleted.has(id));

  if (isAdvancement(priorState, recalced.state)) {
    notifications.push({
      kind: "state_advanced",
      title: "Your Money Map moved forward",
      body: `You advanced from "${priorState}" to "${recalced.state}".`,
    });
  }
  for (const id of newlyCompleted) {
    const m = milestones.completed.find((c) => c.definition.id === id)!;
    notifications.push({
      kind: "milestone_completed",
      title: "Milestone complete",
      body: `You completed "${m.definition.title}". `,
    });
  }
  const recs = generateRecommendations(recalced, milestones);
  if (priorOnTrack && !recs.onTrack) {
    notifications.push({
      kind: "off_track",
      title: "Let's get back on track",
      body: `Your biggest gap right now is ${recs.constraint.dimension.replace(/_/g, " ")}.`,
    });
  } else if (!priorOnTrack && recs.onTrack) {
    notifications.push({
      kind: "off_track_cleared",
      title: "Back on track",
      body: "You're on track again — keep the momentum going.",
    });
  }
  if (recalced.recommendedAction && recalced.recommendedAction.id !== map.recommendedAction?.id) {
    notifications.push({
      kind: "new_recommendation",
      title: "New next step",
      body: recalced.recommendedAction.detail ?? recalced.recommendedAction.title,
    });
  }

  return { map: recalced, milestones, notifications, newlyCompletedMilestoneIds: newlyCompleted };
}

/** Apply a list of events in order. */
export function applyEvents(
  map: MoneyMap,
  events: MoneyMapEvent[],
  opts: EngineOptions = {},
): MoneyMap {
  return events.reduce((m, e) => applyEvent(m, e, opts).map, map);
}

// ------------------------------------------------------------------
// Event -> data mutation (step 1)
// ------------------------------------------------------------------

/**
 * The ONLY place events touch domain data. Pure: returns a new map with the
 * inputs updated; all derived fields are left for `recalculate`.
 */
function applyEventToData(map: MoneyMap, event: MoneyMapEvent, now: Date): MoneyMap {
  const cp = { ...map.currentPosition, updatedAt: now.toISOString() };
  const signals: ActivitySignals = { ...map.signals };
  const completedActions: CompletedAction[] = [...map.completedActions];
  const goals = { ...map.goals, secondaryGoals: [...map.goals.secondaryGoals] };
  const identity = { ...map.identity };

  switch (event.type) {
    case "ASSESSMENT_COMPLETED":
      if (event.payload.financialScore != null) {
        cp.currentFinancialScore = event.payload.financialScore;
      }
      break;
    case "INCOME_UPDATED":
      cp.currentIncome = event.payload.monthlyIncome;
      if (event.payload.hourlyWage != null) cp.hourlyWage = event.payload.hourlyWage;
      break;
    case "EXPENSE_UPDATED":
      cp.currentExpenses = event.payload.monthlyExpenses;
      break;
    case "SAVINGS_UPDATED":
      cp.currentSavings = event.payload.savings;
      break;
    case "DEBT_UPDATED":
      cp.currentDebt = event.payload.debt;
      break;
    case "GOAL_CREATED":
      if (event.payload.secondary) goals.secondaryGoals.push(event.payload.goal);
      else goals.primaryGoal = event.payload.goal;
      break;
    case "GOAL_COMPLETED":
      signals.goalsCompleted += 1;
      break;
    case "MILESTONE_COMPLETED":
      completedActions.push({
        id: `milestone.${event.payload.milestoneId}`,
        title: event.payload.milestoneId,
        completedAt: now.toISOString(),
      });
      break;
    case "CHECKIN_COMPLETED":
      if (event.payload.monthlyIncome != null) cp.currentIncome = event.payload.monthlyIncome;
      if (event.payload.monthlyExpenses != null) cp.currentExpenses = event.payload.monthlyExpenses;
      if (event.payload.savings != null) cp.currentSavings = event.payload.savings;
      signals.checkinStreakWeeks += 1;
      signals.monthsTracked += 1;
      signals.lastCheckinAt = now.toISOString();
      break;
    case "CERTIFICATION_COMPLETED":
      signals.certificationsCompleted += 1;
      break;
    case "COURSE_COMPLETED":
      signals.coursesCompleted += 1;
      break;
    case "CREDIT_ACTION_COMPLETED":
      signals.creditActionsCompleted += 1;
      if (event.payload.creditStatus != null) cp.currentCreditStatus = event.payload.creditStatus;
      break;
    case "JOB_STARTED":
      cp.currentIncome = event.payload.monthlyIncome;
      if (event.payload.hourlyWage != null) cp.hourlyWage = event.payload.hourlyWage;
      if (identity.careerStage === "exploring" || identity.careerStage === "pre_apprentice") {
        identity.careerStage = "employed";
      }
      break;
    case "PAY_RAISE_RECORDED":
      cp.currentIncome = event.payload.newMonthlyIncome;
      if (event.payload.newHourlyWage != null) cp.hourlyWage = event.payload.newHourlyWage;
      break;
    case "ASSET_PURCHASED":
      signals.assetsPurchased += 1;
      break;
    case "CAREER_STAGE_CHANGED":
      identity.careerStage = event.payload.stage;
      break;
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }

  return { ...map, identity, currentPosition: cp, signals, goals, completedActions };
}
