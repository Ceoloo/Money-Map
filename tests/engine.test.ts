import { describe, it, expect } from "vitest";
import {
  createMoneyMap,
  applyEvent,
  applyEvents,
  recalculate,
  buildSnapshot,
  buildCoachContext,
  toDashboardView,
  evaluateMilestones,
  DEFAULT_MILESTONES,
  analyticsForApply,
  SCORE_DISCLAIMER,
} from "../src/index.js";
import { apprenticeSeed, FIXED_NOW } from "./helpers.js";

const opts = { now: FIXED_NOW };

describe("money map orchestrator", () => {
  it("runs the full pipeline on an event and bumps the version", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const res = applyEvent(
      map,
      { type: "PAY_RAISE_RECORDED", mapId: map.id, payload: { newMonthlyIncome: 2500, newHourlyWage: 25 } },
      opts,
    );
    expect(res.map.currentPosition.currentIncome).toBe(2500);
    expect(res.map.currentPosition.hourlyWage).toBe(25);
    expect(res.map.version).toBe(map.version + 1);
  });

  it("recalculation is pure and idempotent", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const a = recalculate(map, opts).map;
    const b = recalculate(a, opts).map;
    expect(a.scorecard.overall).toBe(b.scorecard.overall);
    expect(a.state).toBe(b.state);
  });

  it("emits a milestone_completed notification when a target is crossed", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const res = applyEvent(
      map,
      { type: "SAVINGS_UPDATED", mapId: map.id, payload: { savings: 1000 } },
      opts,
    );
    const kinds = res.notifications.map((n) => n.kind);
    expect(kinds).toContain("milestone_completed");
    expect(res.newlyCompletedMilestoneIds).toContain("stability.emergency_fund_1000");
  });

  it("emits a state_advanced notification when the student moves forward", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const res = applyEvents2(map);
    expect(res.some((n) => n === "state_advanced")).toBe(true);
  });

  it("a pay raise flows through income power and career progress", () => {
    const before = createMoneyMap(apprenticeSeed(), opts);
    const after = applyEvent(
      before,
      { type: "PAY_RAISE_RECORDED", mapId: before.id, payload: { newMonthlyIncome: 3600, newHourlyWage: 25 } },
      opts,
    ).map;
    expect(after.scorecard.dimensions.income_power.score).toBeGreaterThan(
      before.scorecard.dimensions.income_power.score,
    );
    expect(after.progress.careerProgress).toBeGreaterThanOrEqual(before.progress.careerProgress);
  });

  it("credit action updates credit readiness", () => {
    const before = createMoneyMap(apprenticeSeed(), opts);
    const after = applyEvent(
      before,
      { type: "CREDIT_ACTION_COMPLETED", mapId: before.id, payload: { action: "paid on time", creditStatus: "good" } },
      opts,
    ).map;
    expect(after.scorecard.dimensions.credit_readiness.score).toBeGreaterThan(
      before.scorecard.dimensions.credit_readiness.score,
    );
  });

  it("builds a dashboard view with the disclaimer and a prominent focus", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const milestones = evaluateMilestones(map, DEFAULT_MILESTONES, FIXED_NOW);
    const view = toDashboardView(map, milestones, FIXED_NOW);
    expect(view.disclaimer).toBe(SCORE_DISCLAIMER);
    expect(view.focus).toBeDefined();
    expect(view.dimensions).toHaveLength(6);
    expect(view.timeline[0]!.label).toBe("START");
    expect(view.timeline[1]!.label).toBe("CURRENT");
  });

  it("builds a shareable snapshot", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const snap = buildSnapshot(map, FIXED_NOW);
    expect(snap.trade).toBe("Electrical");
    expect(snap.emergencyFundPercent).toBeGreaterThanOrEqual(0);
    expect(snap.emergencyFundPercent).toBeLessThanOrEqual(100);
  });

  it("builds coach context grounded in the money map", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const ctx = buildCoachContext(map);
    expect(ctx.trade).toBe("Electrical");
    expect(ctx.primaryGoal.length).toBeGreaterThan(0);
    expect(ctx.financial.monthlyIncome).toBe(1800);
    expect(ctx.recommendedAction).toBeDefined();
  });

  it("produces analytics events reflecting the change", () => {
    const before = createMoneyMap(apprenticeSeed(), opts);
    const event = { type: "SAVINGS_UPDATED" as const, mapId: before.id, payload: { savings: 1000 } };
    const res = applyEvent(before, event, opts);
    const analytics = analyticsForApply(before, event, res);
    const names = analytics.map((a) => a.name);
    expect(names).toContain("money_map_recalculated");
    expect(names).toContain("milestone_completed");
  });
});

// Helper: apply a sequence and return the set of notification kinds seen.
function applyEvents2(map: import("../src/index.js").MoneyMap): string[] {
  const kinds: string[] = [];
  let current = map;
  const events = [
    { type: "SAVINGS_UPDATED" as const, mapId: map.id, payload: { savings: 1200 } },
    { type: "CHECKIN_COMPLETED" as const, mapId: map.id, payload: {} },
    { type: "CHECKIN_COMPLETED" as const, mapId: map.id, payload: {} },
    { type: "CHECKIN_COMPLETED" as const, mapId: map.id, payload: {} },
    { type: "CHECKIN_COMPLETED" as const, mapId: map.id, payload: {} },
  ];
  for (const e of events) {
    const res = applyEvent(current, e, opts);
    current = res.map;
    kinds.push(...res.notifications.map((n) => n.kind));
  }
  return kinds;
}
