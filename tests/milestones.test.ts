import { describe, it, expect } from "vitest";
import {
  createMoneyMap,
  evaluateMilestones,
  DEFAULT_MILESTONES,
  applyEvents,
  resolveMetric,
} from "../src/index.js";
import { apprenticeSeed, FIXED_NOW } from "./helpers.js";

const opts = { now: FIXED_NOW };

describe("milestone engine", () => {
  it("computes progress for the emergency-fund milestone", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const evals = evaluateMilestones(map, DEFAULT_MILESTONES, FIXED_NOW);
    const ef = evals.all.find((m) => m.definition.id === "stability.emergency_fund_1000")!;
    // $400 saved toward $1000 = 40% (matches the spec's worked example).
    expect(Math.round(ef.progress * 100)).toBe(40);
    expect(ef.completed).toBe(false);
  });

  it("marks a milestone complete when the target is reached", () => {
    let map = createMoneyMap(apprenticeSeed(), opts);
    map = applyEvents(
      map,
      [{ type: "SAVINGS_UPDATED", mapId: map.id, payload: { savings: 1000 } }],
      opts,
    );
    const evals = evaluateMilestones(map, DEFAULT_MILESTONES, FIXED_NOW);
    const ef = evals.completed.find((m) => m.definition.id === "stability.emergency_fund_1000");
    expect(ef).toBeDefined();
  });

  it("handles descending (debt) metrics: progress rises as debt falls", () => {
    let map = createMoneyMap(apprenticeSeed(), opts); // starting debt 1200
    const before = evaluateMilestones(map, DEFAULT_MILESTONES, FIXED_NOW).all.find(
      (m) => m.definition.metric === "debt",
    )!;
    map = applyEvents(
      map,
      [{ type: "DEBT_UPDATED", mapId: map.id, payload: { debt: 600 } }],
      opts,
    );
    const after = evaluateMilestones(map, DEFAULT_MILESTONES, FIXED_NOW).all.find(
      (m) => m.definition.metric === "debt",
    )!;
    expect(after.progress).toBeGreaterThan(before.progress);
    expect(Math.round(after.progress * 100)).toBe(50); // paid 600 of 1200
  });

  it("picks a current and next milestone", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const evals = evaluateMilestones(map, DEFAULT_MILESTONES, FIXED_NOW);
    expect(evals.current).toBeDefined();
    expect(evals.next).toBeDefined();
    expect(evals.current!.definition.id).not.toBe(evals.next!.definition.id);
  });

  it("supports admin-configured catalogs", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const customCatalog = [
      {
        id: "custom.save_250",
        category: "stability" as const,
        title: "Save $250",
        description: "Custom milestone",
        metric: "savings" as const,
        target: 250,
        order: 1,
      },
    ];
    const evals = evaluateMilestones(map, customCatalog, FIXED_NOW);
    expect(evals.all).toHaveLength(1);
    expect(evals.completed).toHaveLength(1); // $400 > $250
  });

  it("resolveMetric reads the right quantities", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    expect(resolveMetric(map, "savings")).toBe(400);
    expect(resolveMetric(map, "monthly_income")).toBe(1800);
    expect(resolveMetric(map, "map_completed")).toBe(1);
  });
});
