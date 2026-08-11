/**
 * Money Map — Core Product Engine
 * ------------------------------------------------------------------
 * Public entry point. Money Map is the operating system of the student
 * experience: every other capability feeds into it and reads from it. This
 * package is the framework-agnostic core — domain model, state machine, event
 * model, milestone/recommendation/scoring engines, progress calculation, and
 * the service + UI/analytics/coach contracts.
 */

// Domain
export * from "./domain/types.js";
export * from "./domain/events.js";
export { DEFAULT_MILESTONES } from "./domain/milestones.js";

// Engine
export * from "./engine/finance.js";
export * from "./engine/scoring.js";
export * from "./engine/stateMachine.js";
export * from "./engine/milestoneEngine.js";
export * from "./engine/recommendation.js";
export * from "./engine/progress.js";
export * from "./engine/snapshot.js";
export {
  createMoneyMap,
  recalculate,
  applyEvent,
  applyEvents,
  type EngineOptions,
  type EngineNotification,
  type ApplyEventResult,
  type RecalcResult,
} from "./engine/moneyMapEngine.js";

// Contracts
export * from "./contracts/ui.js";
export * from "./contracts/analytics.js";
export * from "./contracts/coach.js";

// Service
export * from "./service.js";
