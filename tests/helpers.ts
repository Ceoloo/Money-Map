import type { MoneyMapSeed } from "../src/index.js";

/** A realistic seed matching the spec's worked example (electrical apprentice). */
export function apprenticeSeed(overrides: Partial<MoneyMapSeed> = {}): MoneyMapSeed {
  return {
    id: "map_1",
    identity: {
      studentId: "student_1",
      trade: "Electrical",
      cohort: "2026-fall",
      careerStage: "apprentice",
    },
    startingPoint: {
      startingIncome: 1800,
      startingSavings: 400,
      startingDebt: 1200,
      startingCreditStatus: "building",
      startingExpenses: 1100,
      startingAssetPosition: 0,
      startingFinancialScore: 25,
      assessmentDate: "2026-08-01",
    },
    goals: {
      primaryGoal: "Build a $1,000 emergency fund",
      secondaryGoals: ["Reach $22/hr", "Buy required tools"],
      targetIncome: 6250,
      targetSavings: 5000,
      targetDebt: 0,
      targetAsset: 2000,
      targetDate: "2027-08-01",
      emergencyFundMonths: 3,
    },
    ...overrides,
  };
}

export const FIXED_NOW = new Date("2026-08-11T12:00:00.000Z");
