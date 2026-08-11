# Money Map — Core Product Engine

Money Map is not a financial-literacy module. It is the **core product engine**
that powers the student's entire experience. Every student exists in a
continuously evolving financial/career state, and the platform must always be
able to answer:

- Where is this student now?
- Where are they trying to go?
- What is the next milestone?
- What should they do next?
- Are they progressing?

This package is the **framework-agnostic core** that answers those questions. It
has no I/O and no framework dependencies, so the same engine runs on a server,
in an edge function, or in tests. Persistence, transport, and delivery live
behind small ports at the service boundary.

```
STARTING POINT → CURRENT POSITION → NEXT MILESTONE → RECOMMENDED ACTION
      → PROGRESS → UPDATED POSITION → NEXT MILESTONE →  (continuous loop)
```

## The build directive → where it lives

The core was built foundation-first. Each foundation maps to a concrete module:

| # | Foundation | Location |
|---|------------|----------|
| 1 | Domain model | `src/domain/types.ts` |
| 2 | Database schema | `db/schema.sql` (PostgreSQL / Supabase) |
| 3 | State machine | `src/engine/stateMachine.ts` |
| 4 | Event model | `src/domain/events.ts` |
| 5 | Milestone engine | `src/domain/milestones.ts` + `src/engine/milestoneEngine.ts` |
| 6 | Recommendation & priority engines | `src/engine/recommendation.ts` |
| 7 | Progress / scoring engine | `src/engine/scoring.ts` + `src/engine/progress.ts` |
| 8 | API / service boundary | `src/service.ts` |
| 9 | UI data contracts | `src/contracts/ui.ts` |
| 10 | Analytics events | `src/contracts/analytics.ts` |

Supporting: `src/engine/moneyMapEngine.ts` (the orchestrator), `src/engine/snapshot.ts`
(shareable snapshot + adaptive timeline), `src/contracts/coach.ts` (AI Coach
grounding context), `src/engine/finance.ts` (shared pure math).

## The MoneyMap object

The `MoneyMap` aggregate (`src/domain/types.ts`) is the single unified student
record. Its **inputs** (identity, starting point, current position, goals,
activity signals) are the source of truth; its **derived** fields (state,
scorecard, milestones, recommendations, progress) are always a pure function of
those inputs and are recomputed on every change.

## Money Map as orchestrator

Other modules never write derived state directly — they emit **events**, and the
Money Map recalculates itself. This is what turns disconnected modules into one
record:

```
Credit Builder     → CREDIT_ACTION_COMPLETED  → credit readiness ↑
Savings Goal       → SAVINGS_UPDATED           → savings + emergency-fund progress ↑
Career Module      → CERTIFICATION_COMPLETED   → income power ↑
Weekly Check-In    → CHECKIN_COMPLETED         → current position recalculated
Asset Goal         → ASSET_PURCHASED           → asset readiness ↑
Course             → COURSE_COMPLETED          → consistency / education progress ↑
Employer           → JOB_STARTED / PAY_RAISE   → income & career state ↑
```

Every event runs the same fixed pipeline (`applyEvent`):

1. Update the relevant domain data
2. Recalculate the scorecard
3. Determine the current state (from the data — students don't all follow one path)
4. Evaluate milestones
5. Generate recommendations & rank them
6. Update progress
7. Emit notifications
8. Record the event (append-only log)

## Transparent, multi-dimensional scoring

A student is never reduced to one arbitrary number. The scorecard exposes six
dimensions — **Financial Stability, Income Power, Credit Readiness, Asset
Readiness, Business Readiness, Consistency** — and every dimension exposes the
factors that built it, each with a score, a weight, and a plain-language
explanation. The overall score is the visible weighted rollup.

> The Money Map score is a **coaching signal**, never a credit, underwriting, or
> official financial score. `SCORE_DISCLAIMER` is attached to every UI view.

## Quick start

```ts
import { createMoneyMap, applyEvent, toDashboardView, evaluateMilestones,
         DEFAULT_MILESTONES } from "@money-map/core";

// Open a Money Map from a baseline assessment.
let map = createMoneyMap({
  id: "map_1",
  identity: { studentId: "s1", trade: "Electrical", careerStage: "apprentice" },
  startingPoint: { startingIncome: 1800, startingSavings: 400, startingDebt: 1200,
    startingCreditStatus: "building", startingExpenses: 1100, startingAssetPosition: 0,
    startingFinancialScore: 25, assessmentDate: "2026-08-01" },
  goals: { primaryGoal: "Build a $1,000 emergency fund", secondaryGoals: [],
    targetIncome: 6250, targetSavings: 5000, targetDebt: 0, targetAsset: 2000,
    emergencyFundMonths: 3 },
});

// A savings deposit flows through the whole engine.
const { map: updated, notifications } = applyEvent(map,
  { type: "SAVINGS_UPDATED", mapId: map.id, payload: { savings: 1000 } });

// Project to the dashboard contract (focus card, dimensions, timeline, snapshot).
const view = toDashboardView(updated,
  evaluateMilestones(updated, DEFAULT_MILESTONES));
console.log(view.focus);   // the ONE thing to do next
```

### With persistence (service boundary)

```ts
import { MoneyMapService } from "@money-map/core";

const service = new MoneyMapService({ store, notifications, analytics });
await service.create(seed);
const view = await service.ingest({ type: "PAY_RAISE_RECORDED", mapId: "map_1",
  payload: { newMonthlyIncome: 3600, newHourlyWage: 25 }, source: "employer" });
```

Implement the `MoneyMapStore`, `NotificationSink`, and `AnalyticsSink` ports for
your infrastructure (the `db/schema.sql` tables map 1:1 to a Postgres/Supabase
adapter).

## Scripts

```bash
npm install
npm test         # vitest — 34 tests across scoring, state, milestones, recs, engine, service
npm run typecheck
npm run build    # emits dist/
```

## Design principles

- **Derived state is never stored as truth.** The event log rebuilds everything.
- **Milestones are data.** The default catalog ships in code, but the engine
  accepts any catalog so admins can reshape the journey (`milestone_definitions`).
- **The state is derived from data**, not a fixed rail — different students take
  different paths.
- **History is preserved.** Snapshots and the append-only event log mean progress
  is never silently overwritten.
- **Everything connects to the Money Map.** If a feature doesn't move the student
  forward on their map, question whether it belongs in the core product.
