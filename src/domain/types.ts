/**
 * Money Map — Domain Model
 * ------------------------------------------------------------------
 * The MoneyMap is the central domain object. Every student has exactly
 * one living MoneyMap that continuously evolves as they take actions and
 * submit new information. It is not a static dashboard: it is the operating
 * state of the student inside the product.
 *
 * This file defines the shape of that state. It is intentionally free of
 * behaviour — all calculation lives in `src/engine`. Keeping the data model
 * pure makes it trivial to persist (see `db/schema.sql`), serialize over an
 * API (see `src/contracts`), and reason about in tests.
 */

// ------------------------------------------------------------------
// Shared primitives
// ------------------------------------------------------------------

/** ISO-8601 date string, e.g. "2026-08-11". */
export type ISODate = string;

/** ISO-8601 timestamp string, e.g. "2026-08-11T14:03:00.000Z". */
export type ISOTimestamp = string;

/** A monetary amount in whole currency units (USD). Never store cents-as-float. */
export type Money = number;

/** A bounded score in the inclusive range [0, 100]. */
export type Score = number;

/** A progress ratio in the inclusive range [0, 1]. */
export type Ratio = number;

// ------------------------------------------------------------------
// Career
// ------------------------------------------------------------------

/**
 * A student's career stage. Career advancement directly affects financial
 * planning, so it is a first-class part of the Money Map, not a side module.
 */
export type CareerStage =
  | "exploring"
  | "pre_apprentice"
  | "apprentice"
  | "journeyman"
  | "employed"
  | "advancing"
  | "business_owner";

/** Credit standing bucket. We never store or expose a real bureau score. */
export type CreditStatus =
  | "unknown"
  | "none"
  | "building"
  | "fair"
  | "good"
  | "excellent";

// ------------------------------------------------------------------
// Money Map lifecycle state
// ------------------------------------------------------------------

/**
 * The lifecycle state of a Money Map. The state is DERIVED from the
 * student's actual data (see `engine/stateMachine.ts`) — students do not all
 * follow the same linear path, so the ordering here is a guide, not a rail.
 */
export type MoneyMapState =
  | "onboarding"
  | "baseline_created"
  | "foundation"
  | "stabilizing"
  | "building"
  | "accelerating"
  | "asset_acquisition"
  | "income_growth"
  | "business_ready"
  | "wealth_building";

// ------------------------------------------------------------------
// Scoring dimensions
// ------------------------------------------------------------------

/**
 * The six transparent dimensions the Money Map score is built from. A student
 * is never reduced to a single arbitrary number — the overall score is always
 * decomposable into these.
 */
export type ScoreDimension =
  | "financial_stability"
  | "income_power"
  | "credit_readiness"
  | "asset_readiness"
  | "business_readiness"
  | "consistency";

/** A single named contributing factor inside a dimension, for transparency. */
export interface ScoreFactor {
  key: string;
  label: string;
  /** This factor's own 0–100 score. */
  score: Score;
  /** How much this factor counts toward the dimension (weights sum to 1). */
  weight: Ratio;
  /** Plain-language explanation shown to the student. */
  explanation: string;
}

/** The computed result for one scoring dimension. */
export interface DimensionScore {
  dimension: ScoreDimension;
  score: Score;
  factors: ScoreFactor[];
}

/** The full transparent scorecard. */
export interface Scorecard {
  overall: Score;
  dimensions: Record<ScoreDimension, DimensionScore>;
  /** Per-dimension weights used to roll up the overall score (sum to 1). */
  weights: Record<ScoreDimension, Ratio>;
  computedAt: ISOTimestamp;
}

// ------------------------------------------------------------------
// Identity / Starting Point / Current Position / Goals
// ------------------------------------------------------------------

export interface Identity {
  studentId: string;
  trade: string;
  cohort?: string;
  careerStage: CareerStage;
}

/**
 * The immutable-ish baseline captured at assessment time. This is the "you
 * are here" pin the whole journey is measured against and should not be
 * silently overwritten (history is preserved via snapshots).
 */
export interface StartingPoint {
  startingIncome: Money; // monthly
  startingSavings: Money;
  startingDebt: Money;
  startingCreditStatus: CreditStatus;
  startingExpenses: Money; // monthly essential expenses
  startingAssetPosition: Money;
  startingFinancialScore: Score;
  assessmentDate: ISODate;
}

/** The live position, updated every time the student submits new data. */
export interface CurrentPosition {
  currentIncome: Money; // monthly
  currentSavings: Money;
  currentDebt: Money;
  currentExpenses: Money; // monthly essential expenses
  currentCreditStatus: CreditStatus;
  /** Ratio toward the emergency-fund target, [0, 1]. */
  currentEmergencyFundProgress: Ratio;
  currentFinancialScore: Score;
  /** Optional hourly wage — many trade students think in $/hr. */
  hourlyWage?: Money;
  updatedAt: ISOTimestamp;
}

export interface Goals {
  primaryGoal: string;
  secondaryGoals: string[];
  targetIncome: Money; // monthly
  targetSavings: Money;
  targetDebt: Money; // usually 0 or a paydown target
  targetAsset: Money;
  targetDate?: ISODate;
  /** Emergency-fund target in months of essential expenses (default 3). */
  emergencyFundMonths: number;
}

// ------------------------------------------------------------------
// Milestones
// ------------------------------------------------------------------

export type MilestoneCategory =
  | "foundation"
  | "stability"
  | "career"
  | "asset"
  | "growth"
  | "business"
  | "wealth";

/**
 * A milestone definition. Definitions are data — admins can configure the
 * catalog (see `engine/milestones.ts`). The `metric`/`target` pair is
 * evaluated against a `MilestoneContext` to compute progress.
 */
export interface MilestoneDefinition {
  id: string;
  category: MilestoneCategory;
  title: string;
  description: string;
  /** Which measurable quantity this milestone tracks. */
  metric: MilestoneMetric;
  /** The value of `metric` that marks completion. */
  target: number;
  /** Ordering hint within a category (lower = earlier). */
  order: number;
  /** States in which this milestone is eligible to be surfaced. Empty = any. */
  eligibleStates?: MoneyMapState[];
  /** Optional soft deadline expressed in days from when it becomes active. */
  deadlineDays?: number;
  /** Relative importance used by the priority engine (default 1). */
  weight?: number;
}

/** Named quantities a milestone can measure. Extensible by admins. */
export type MilestoneMetric =
  | "savings"
  | "emergency_fund_amount"
  | "emergency_fund_ratio"
  | "monthly_income"
  | "hourly_wage"
  | "debt"
  | "asset_position"
  | "certifications_completed"
  | "courses_completed"
  | "assets_purchased"
  | "checkin_streak_weeks"
  | "months_tracked"
  | "budget_created"
  | "business_revenue"
  | "map_completed";

/** A milestone with its evaluated progress against the current position. */
export interface EvaluatedMilestone {
  definition: MilestoneDefinition;
  /** Current measured value of the milestone's metric. */
  current: number;
  target: number;
  /** Progress toward the target, clamped to [0, 1]. */
  progress: Ratio;
  completed: boolean;
  /** Deadline computed from `deadlineDays`, if any. */
  deadline?: ISODate;
  overdue: boolean;
}

// ------------------------------------------------------------------
// Actions & Recommendations
// ------------------------------------------------------------------

export interface RecommendedAction {
  id: string;
  title: string;
  /** The plain-language reason this is recommended right now. */
  why: string;
  /** The milestone this action moves the student toward, if any. */
  milestoneId?: string;
  /** Expected progress delta toward that milestone, [0, 1]. */
  expectedProgress: Ratio;
  /** Priority score assigned by the priority engine (higher = do first). */
  priority: number;
  /** Optional concrete numbers, e.g. "Save $75/week for 8 weeks". */
  detail?: string;
}

export interface CompletedAction {
  id: string;
  title: string;
  completedAt: ISOTimestamp;
}

// ------------------------------------------------------------------
// Progress rollups
// ------------------------------------------------------------------

export interface ProgressSummary {
  overallProgress: Ratio;
  financialProgress: Ratio;
  careerProgress: Ratio;
  savingsProgress: Ratio;
  creditProgress: Ratio;
  assetProgress: Ratio;
  consistencyScore: Score;
}

// ------------------------------------------------------------------
// Activity signals (fed by other modules)
// ------------------------------------------------------------------

/**
 * Rolling activity signals that other modules contribute to. These are how
 * Credit Builder, Courses, Check-ins, Career, etc. feed the Money Map without
 * the core engine needing to know about each module directly.
 */
export interface ActivitySignals {
  certificationsCompleted: number;
  coursesCompleted: number;
  creditActionsCompleted: number;
  assetsPurchased: number;
  /** Consecutive weeks with a completed check-in. */
  checkinStreakWeeks: number;
  /** Total distinct weeks the student has tracked expenses. */
  monthsTracked: number;
  goalsCompleted: number;
  /** Whether the student has created their first budget. */
  budgetCreated: boolean;
  /** Monthly revenue from any side business, if applicable. */
  businessMonthlyRevenue: Money;
  lastCheckinAt?: ISOTimestamp;
}

// ------------------------------------------------------------------
// The MoneyMap aggregate
// ------------------------------------------------------------------

/**
 * The complete Money Map aggregate for a student. Derived fields (scorecard,
 * milestones, recommendations, progress, state) are recomputed by the engine
 * whenever an event is applied — they are stored so reads are cheap, but they
 * are always a pure function of the inputs above them.
 */
export interface MoneyMap {
  id: string;
  identity: Identity;
  startingPoint: StartingPoint;
  currentPosition: CurrentPosition;
  goals: Goals;
  signals: ActivitySignals;

  // ---- derived ----
  state: MoneyMapState;
  scorecard: Scorecard;
  currentMilestone?: EvaluatedMilestone;
  nextMilestone?: EvaluatedMilestone;
  recommendedAction?: RecommendedAction;
  recommendedActions: RecommendedAction[];
  completedActions: CompletedAction[];
  progress: ProgressSummary;

  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
  version: number;
}

/** The inputs required to open a brand-new Money Map (pre-derivation). */
export interface MoneyMapSeed {
  id: string;
  identity: Identity;
  startingPoint: StartingPoint;
  goals: Goals;
  currentPosition?: Partial<CurrentPosition>;
  signals?: Partial<ActivitySignals>;
}
