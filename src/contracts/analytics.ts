/**
 * Money Map — Analytics Events
 * ------------------------------------------------------------------
 * A typed analytics contract so product/growth can measure whether the Money
 * Map is actually moving students forward. These are distinct from domain
 * events (`domain/events.ts`): domain events change state, analytics events
 * observe it. The engine emits analytics from what changed on each apply.
 */

import type { MoneyMap, MoneyMapState, ScoreDimension } from "../domain/types.js";
import type { ApplyEventResult } from "../engine/moneyMapEngine.js";
import type { MoneyMapEvent } from "../domain/events.js";

export type AnalyticsEventName =
  | "money_map_created"
  | "money_map_recalculated"
  | "state_advanced"
  | "milestone_completed"
  | "recommendation_generated"
  | "score_changed"
  | "went_off_track"
  | "returned_on_track";

export interface AnalyticsEvent {
  name: AnalyticsEventName;
  mapId: string;
  studentId: string;
  properties: Record<string, string | number | boolean | null>;
  timestamp: string;
}

function base(map: MoneyMap, name: AnalyticsEventName): AnalyticsEvent {
  return {
    name,
    mapId: map.id,
    studentId: map.identity.studentId,
    properties: {},
    timestamp: map.updatedAt,
  };
}

/** Analytics for a freshly created Money Map. */
export function analyticsForCreate(map: MoneyMap): AnalyticsEvent[] {
  const e = base(map, "money_map_created");
  e.properties = {
    trade: map.identity.trade,
    cohort: map.identity.cohort ?? null,
    career_stage: map.identity.careerStage,
    state: map.state,
    overall_score: Math.round(map.scorecard.overall),
  };
  return [e];
}

/**
 * Derive analytics events from the result of applying a domain event. Compares
 * the before/after maps to emit precise, low-noise signals.
 */
export function analyticsForApply(
  before: MoneyMap,
  domainEvent: MoneyMapEvent,
  result: ApplyEventResult,
): AnalyticsEvent[] {
  const after = result.map;
  const events: AnalyticsEvent[] = [];

  const recalced = base(after, "money_map_recalculated");
  recalced.properties = {
    trigger: domainEvent.type,
    state: after.state,
    overall_score: Math.round(after.scorecard.overall),
  };
  events.push(recalced);

  if (before.state !== after.state) {
    const e = base(after, "state_advanced");
    e.properties = { from: before.state as MoneyMapState, to: after.state };
    events.push(e);
  }

  for (const id of result.newlyCompletedMilestoneIds) {
    const e = base(after, "milestone_completed");
    e.properties = { milestone_id: id };
    events.push(e);
  }

  const scoreDelta = Math.round(after.scorecard.overall - before.scorecard.overall);
  if (scoreDelta !== 0) {
    const e = base(after, "score_changed");
    e.properties = {
      delta: scoreDelta,
      overall_score: Math.round(after.scorecard.overall),
      weakest_dimension: weakestDimension(after),
    };
    events.push(e);
  }

  if (after.recommendedAction && after.recommendedAction.id !== before.recommendedAction?.id) {
    const e = base(after, "recommendation_generated");
    e.properties = {
      action_id: after.recommendedAction.id,
      milestone_id: after.recommendedAction.milestoneId ?? null,
    };
    events.push(e);
  }

  for (const n of result.notifications) {
    if (n.kind === "off_track") events.push(base(after, "went_off_track"));
    if (n.kind === "off_track_cleared") events.push(base(after, "returned_on_track"));
  }

  return events;
}

function weakestDimension(map: MoneyMap): ScoreDimension {
  return (Object.entries(map.scorecard.dimensions).sort(
    (a, b) => a[1].score - b[1].score,
  )[0]![0]) as ScoreDimension;
}
