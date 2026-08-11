import { describe, it, expect } from "vitest";
import {
  createMoneyMap,
  determineState,
  isAdvancement,
  stateRank,
  applyEvents,
} from "../src/index.js";
import { apprenticeSeed, FIXED_NOW } from "./helpers.js";

const opts = { now: FIXED_NOW };

describe("state machine", () => {
  it("derives state from data, not a fixed track", () => {
    // Baseline apprentice with a small starting cushion.
    const map = createMoneyMap(apprenticeSeed(), opts);
    // $400 saved >= $100 => at least stabilizing.
    expect(["stabilizing", "building"]).toContain(map.state);
  });

  it("advances as savings and consistency grow", () => {
    let map = createMoneyMap(apprenticeSeed(), opts);
    const start = map.state;

    map = applyEvents(
      map,
      [
        { type: "SAVINGS_UPDATED", mapId: map.id, payload: { savings: 1200 } },
        { type: "CHECKIN_COMPLETED", mapId: map.id, payload: {} },
        { type: "CHECKIN_COMPLETED", mapId: map.id, payload: {} },
        { type: "CHECKIN_COMPLETED", mapId: map.id, payload: {} },
        { type: "CHECKIN_COMPLETED", mapId: map.id, payload: {} },
      ],
      opts,
    );

    expect(stateRank(map.state)).toBeGreaterThanOrEqual(stateRank(start));
    // $1000+ saved AND 4-week streak => accelerating (or beyond).
    expect(stateRank(map.state)).toBeGreaterThanOrEqual(stateRank("accelerating"));
  });

  it("reaches wealth_building when emergency fund is full and debt is at target", () => {
    let map = createMoneyMap(apprenticeSeed(), opts);
    // 3 months * $1100 = $3300 target; clear debt to 0 target.
    map = applyEvents(
      map,
      [
        { type: "SAVINGS_UPDATED", mapId: map.id, payload: { savings: 3300 } },
        { type: "DEBT_UPDATED", mapId: map.id, payload: { debt: 0 } },
      ],
      opts,
    );
    expect(map.state).toBe("wealth_building");
  });

  it("isAdvancement compares rank correctly", () => {
    expect(isAdvancement("foundation", "building")).toBe(true);
    expect(isAdvancement("building", "foundation")).toBe(false);
    expect(isAdvancement("building", "building")).toBe(false);
  });

  it("falls back to onboarding when there is no data", () => {
    const map = createMoneyMap(apprenticeSeed(), opts);
    const barren = {
      ...map,
      startingPoint: { ...map.startingPoint, assessmentDate: "" as unknown as string },
      currentPosition: { ...map.currentPosition, currentSavings: 0 },
      signals: { ...map.signals, budgetCreated: false, monthsTracked: 0, checkinStreakWeeks: 0 },
    };
    expect(determineState(barren)).toBe("onboarding");
  });
});
