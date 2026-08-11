/**
 * Money Map — Default Milestone Catalog
 * ------------------------------------------------------------------
 * Milestones are DATA, not code. This file ships a sensible default catalog,
 * but the engine accepts any catalog, so admins can add, remove, reorder, or
 * retarget milestones without a code change (they would be stored in the
 * `milestone_definitions` table and loaded at runtime).
 *
 * Each definition names a `metric` and a `target`. The milestone engine
 * (`engine/milestoneEngine.ts`) resolves the metric against the student's
 * current Money Map to compute progress — so definitions stay declarative.
 */

import type { MilestoneDefinition } from "./types.js";

export const DEFAULT_MILESTONES: MilestoneDefinition[] = [
  // ---- Foundation ----
  {
    id: "foundation.complete_money_map",
    category: "foundation",
    title: "Complete your Money Map",
    description: "Finish your baseline assessment so we know where you're starting.",
    metric: "map_completed",
    target: 1,
    order: 10,
    weight: 1.2,
  },
  {
    id: "foundation.first_budget",
    category: "foundation",
    title: "Create your first budget",
    description: "Build a simple budget you can actually stick to.",
    metric: "budget_created",
    target: 1,
    order: 20,
    weight: 1.1,
  },
  {
    id: "foundation.save_first_100",
    category: "foundation",
    title: "Save your first $100",
    description: "The first $100 proves the habit works.",
    metric: "savings",
    target: 100,
    order: 30,
    weight: 1,
  },
  {
    id: "foundation.track_30_days",
    category: "foundation",
    title: "Track expenses for 30 days",
    description: "Four weekly check-ins in a row.",
    metric: "checkin_streak_weeks",
    target: 4,
    order: 40,
    deadlineDays: 45,
    weight: 1,
  },

  // ---- Stability ----
  {
    id: "stability.save_500",
    category: "stability",
    title: "Save $500",
    description: "A real cushion against small emergencies.",
    metric: "savings",
    target: 500,
    order: 50,
    weight: 1.1,
  },
  {
    id: "stability.starter_emergency_fund",
    category: "stability",
    title: "Build a starter emergency fund",
    description: "Reach a full month of essential expenses saved.",
    metric: "emergency_fund_ratio",
    target: 0.34,
    order: 60,
    weight: 1.3,
  },
  {
    id: "stability.emergency_fund_1000",
    category: "stability",
    title: "Reach $1,000 emergency savings",
    description: "The classic first emergency-fund target.",
    metric: "emergency_fund_amount",
    target: 1000,
    order: 70,
    weight: 1.4,
  },

  // ---- Career ----
  {
    id: "career.first_certification",
    category: "career",
    title: "Complete a trade certification",
    description: "Certifications raise your earning power.",
    metric: "certifications_completed",
    target: 1,
    order: 80,
    weight: 1.2,
  },
  {
    id: "career.reach_22_hr",
    category: "career",
    title: "Reach a $22/hr wage",
    description: "A concrete wage target on the way up.",
    metric: "hourly_wage",
    target: 22,
    order: 90,
    weight: 1.2,
  },

  // ---- Asset ----
  {
    id: "asset.buy_required_tools",
    category: "asset",
    title: "Buy your required tools",
    description: "Own the tools your trade requires.",
    metric: "assets_purchased",
    target: 1,
    order: 100,
    weight: 1,
  },
  {
    id: "asset.build_transport_fund",
    category: "asset",
    title: "Build a reliable-transport fund",
    description: "Save toward dependable transportation to work.",
    metric: "asset_position",
    target: 2000,
    order: 110,
    weight: 1,
  },

  // ---- Growth ----
  {
    id: "growth.reach_50k",
    category: "growth",
    title: "Reach $50K annual income",
    description: "Roughly $4,167/month.",
    metric: "monthly_income",
    target: 4167,
    order: 120,
    weight: 1.1,
  },
  {
    id: "growth.reach_60k",
    category: "growth",
    title: "Reach $60K annual income",
    description: "Roughly $5,000/month.",
    metric: "monthly_income",
    target: 5000,
    order: 130,
    weight: 1.1,
  },
  {
    id: "growth.reach_75k",
    category: "growth",
    title: "Reach $75K annual income",
    description: "Roughly $6,250/month.",
    metric: "monthly_income",
    target: 6250,
    order: 140,
    weight: 1.2,
  },

  // ---- Business ----
  {
    id: "business.first_1000_revenue",
    category: "business",
    title: "Earn your first $1,000 in side revenue",
    description: "Prove there's a market for your skill.",
    metric: "business_revenue",
    target: 1000,
    order: 150,
    weight: 1,
  },

  // ---- Wealth ----
  {
    id: "wealth.emergency_fund_complete",
    category: "wealth",
    title: "Complete your full emergency fund",
    description: "Reach your target months of expenses saved.",
    metric: "emergency_fund_ratio",
    target: 1,
    order: 160,
    weight: 1.3,
  },
  {
    id: "wealth.debt_free_target",
    category: "wealth",
    title: "Reach your debt target",
    description: "Pay debt down to your goal level.",
    metric: "debt",
    target: 0,
    order: 170,
    weight: 1.2,
  },
];
