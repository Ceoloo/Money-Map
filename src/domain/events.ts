/**
 * Money Map — Event Model
 * ------------------------------------------------------------------
 * The Money Map is event-driven. Every meaningful change to a student's
 * situation arrives as a typed event. When an event is applied the engine
 * runs a fixed pipeline (see `engine/moneyMapEngine.ts`):
 *
 *   1. Update the relevant domain data
 *   2. Recalculate the Money Map
 *   3. Determine current state
 *   4. Evaluate milestones
 *   5. Generate recommendations
 *   6. Update progress
 *   7. Emit notifications
 *   8. Record the event
 *
 * Events are the contract other modules use to talk to the Money Map, so they
 * are deliberately small and explicit.
 */

import type { CareerStage, CreditStatus, ISOTimestamp, Money } from "./types.js";

export type MoneyMapEventType =
  | "ASSESSMENT_COMPLETED"
  | "INCOME_UPDATED"
  | "EXPENSE_UPDATED"
  | "SAVINGS_UPDATED"
  | "DEBT_UPDATED"
  | "GOAL_CREATED"
  | "GOAL_COMPLETED"
  | "MILESTONE_COMPLETED"
  | "CHECKIN_COMPLETED"
  | "CERTIFICATION_COMPLETED"
  | "COURSE_COMPLETED"
  | "CREDIT_ACTION_COMPLETED"
  | "JOB_STARTED"
  | "PAY_RAISE_RECORDED"
  | "ASSET_PURCHASED"
  | "CAREER_STAGE_CHANGED";

interface BaseEvent<T extends MoneyMapEventType, P> {
  type: T;
  /** The Money Map this event applies to. */
  mapId: string;
  /** When the event occurred (defaults to now if omitted at ingest). */
  occurredAt?: ISOTimestamp;
  /** Free-form origin, e.g. "credit_builder", "weekly_checkin", "coach". */
  source?: string;
  payload: P;
}

export type MoneyMapEvent =
  | BaseEvent<"ASSESSMENT_COMPLETED", { financialScore?: number }>
  | BaseEvent<"INCOME_UPDATED", { monthlyIncome: Money; hourlyWage?: Money }>
  | BaseEvent<"EXPENSE_UPDATED", { monthlyExpenses: Money }>
  | BaseEvent<"SAVINGS_UPDATED", { savings: Money }>
  | BaseEvent<"DEBT_UPDATED", { debt: Money }>
  | BaseEvent<"GOAL_CREATED", { goal: string; secondary?: boolean }>
  | BaseEvent<"GOAL_COMPLETED", { goal: string }>
  | BaseEvent<"MILESTONE_COMPLETED", { milestoneId: string }>
  | BaseEvent<
      "CHECKIN_COMPLETED",
      { monthlyIncome?: Money; monthlyExpenses?: Money; savings?: Money }
    >
  | BaseEvent<"CERTIFICATION_COMPLETED", { name: string }>
  | BaseEvent<"COURSE_COMPLETED", { courseId: string; educationTag?: string }>
  | BaseEvent<"CREDIT_ACTION_COMPLETED", { action: string; creditStatus?: CreditStatus }>
  | BaseEvent<"JOB_STARTED", { employer: string; monthlyIncome: Money; hourlyWage?: Money }>
  | BaseEvent<"PAY_RAISE_RECORDED", { newMonthlyIncome: Money; newHourlyWage?: Money }>
  | BaseEvent<"ASSET_PURCHASED", { name: string; value: Money }>
  | BaseEvent<"CAREER_STAGE_CHANGED", { stage: CareerStage }>;

/** A persisted event record (what lands in `money_map_events`). */
export interface MoneyMapEventRecord {
  id: string;
  mapId: string;
  type: MoneyMapEventType;
  payload: unknown;
  source?: string;
  occurredAt: ISOTimestamp;
  recordedAt: ISOTimestamp;
}
