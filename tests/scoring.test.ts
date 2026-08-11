import { describe, it, expect } from "vitest";
import { computeScorecard, createMoneyMap, DIMENSION_WEIGHTS } from "../src/index.js";
import { apprenticeSeed, FIXED_NOW } from "./helpers.js";

describe("scoring engine", () => {
  it("produces an overall score decomposable into six dimensions", () => {
    const map = createMoneyMap(apprenticeSeed(), { now: FIXED_NOW });
    const sc = map.scorecard;

    expect(Object.keys(sc.dimensions)).toHaveLength(6);
    for (const dim of Object.values(sc.dimensions)) {
      expect(dim.score).toBeGreaterThanOrEqual(0);
      expect(dim.score).toBeLessThanOrEqual(100);
      expect(dim.factors.length).toBeGreaterThan(0);
      // every factor is explained (transparency requirement)
      for (const f of dim.factors) {
        expect(f.explanation.length).toBeGreaterThan(0);
      }
    }
  });

  it("weights sum to 1 and overall matches the weighted rollup", () => {
    const total = Object.values(DIMENSION_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(1, 5);

    const map = createMoneyMap(apprenticeSeed(), { now: FIXED_NOW });
    const sc = computeScorecard(map, FIXED_NOW);
    const expected = (Object.keys(sc.dimensions) as (keyof typeof sc.dimensions)[]).reduce(
      (sum, d) => sum + sc.dimensions[d].score * DIMENSION_WEIGHTS[d],
      0,
    );
    expect(sc.overall).toBeCloseTo(expected, 5);
  });

  it("rewards more savings with a higher financial-stability score", () => {
    const low = createMoneyMap(apprenticeSeed(), { now: FIXED_NOW });
    const high = createMoneyMap(
      apprenticeSeed({ currentPosition: { currentSavings: 5000 } as any }),
      { now: FIXED_NOW },
    );
    expect(high.scorecard.dimensions.financial_stability.score).toBeGreaterThan(
      low.scorecard.dimensions.financial_stability.score,
    );
  });

  it("is deterministic and clamped", () => {
    const map = createMoneyMap(apprenticeSeed(), { now: FIXED_NOW });
    const a = computeScorecard(map, FIXED_NOW);
    const b = computeScorecard(map, FIXED_NOW);
    expect(a.overall).toBe(b.overall);
    expect(a.overall).toBeGreaterThanOrEqual(0);
    expect(a.overall).toBeLessThanOrEqual(100);
  });
});
