import { describe, it, expect } from "vitest";
import { createMoneyMap, biggestConstraint, priorityScore } from "../src/index.js";
import { apprenticeSeed, FIXED_NOW } from "./helpers.js";

const opts = { now: FIXED_NOW };

describe("recommendation & priority engines", () => {
  it("recommends a concrete next action with a plan", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    expect(map.recommendedAction).toBeDefined();
    // Every recommendation carries a concrete, do-this-now plan.
    expect(map.recommendedAction!.detail).toBeTruthy();
    expect(map.recommendedAction!.detail!.length).toBeGreaterThan(0);
    expect(map.recommendedAction!.why.length).toBeGreaterThan(0);
  });

  it("produces a quantified weekly savings plan for dollar goals", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const savingsAction = map.recommendedActions.find(
      (a) => a.milestoneId === "stability.emergency_fund_1000",
    );
    expect(savingsAction?.detail).toMatch(/\$\d+\/week/);
  });

  it("ranks actions by priority (top action has the highest score)", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const scores = map.recommendedActions.map((a) => a.priority);
    const sorted = [...scores].sort((a, b) => b - a);
    expect(scores).toEqual(sorted);
    expect(map.recommendedAction!.id).toBe(map.recommendedActions[0]!.id);
  });

  it("identifies the biggest constraint as the weakest dimension", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const constraint = biggestConstraint(map);
    for (const d of Object.values(map.scorecard.dimensions)) {
      expect(constraint.score).toBeLessThanOrEqual(d.score);
    }
  });

  it("priorityScore is bounded 0..100", () => {
    const s = priorityScore({
      financialRisk: 1,
      careerImpact: 1,
      incomeImpact: 1,
      goalProximity: 1,
      urgency: 1,
      expectedBenefit: 1,
      easiness: 1,
    });
    expect(s).toBeCloseTo(100, 5);
    const z = priorityScore({
      financialRisk: 0,
      careerImpact: 0,
      incomeImpact: 0,
      goalProximity: 0,
      urgency: 0,
      expectedBenefit: 0,
      easiness: 0,
    });
    expect(z).toBe(0);
  });
});
