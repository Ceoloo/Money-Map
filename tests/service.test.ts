import { describe, it, expect } from "vitest";
import {
  MoneyMapService,
  type MoneyMap,
  type MoneyMapEventRecord,
  type EngineNotification,
  type AnalyticsEvent,
} from "../src/index.js";
import { apprenticeSeed, FIXED_NOW } from "./helpers.js";

class MemoryStore {
  maps = new Map<string, MoneyMap>();
  events: MoneyMapEventRecord[] = [];
  async load(id: string) {
    return this.maps.get(id) ?? null;
  }
  async save(map: MoneyMap) {
    this.maps.set(map.id, map);
  }
  async appendEvent(rec: MoneyMapEventRecord) {
    this.events.push(rec);
  }
}

function makeService() {
  const store = new MemoryStore();
  const notifications: EngineNotification[] = [];
  const analytics: AnalyticsEvent[] = [];
  let counter = 0;
  const service = new MoneyMapService({
    store,
    notifications: { deliver: async (_id, n) => void notifications.push(...n) },
    analytics: { track: async (e) => void analytics.push(...e) },
    now: () => FIXED_NOW,
    newId: () => `evt_${++counter}`,
  });
  return { service, store, notifications, analytics };
}

describe("MoneyMapService", () => {
  it("creates, persists, and emits creation analytics", async () => {
    const { service, store, analytics } = makeService();
    const map = await service.create(apprenticeSeed());
    expect(store.maps.get(map.id)).toBeDefined();
    expect(analytics.map((a) => a.name)).toContain("money_map_created");
  });

  it("ingests an event: persists map, appends to history, notifies, tracks", async () => {
    const { service, store, notifications, analytics } = makeService();
    await service.create(apprenticeSeed());

    const view = await service.ingest({
      type: "SAVINGS_UPDATED",
      mapId: "map_1",
      payload: { savings: 1000 },
      source: "savings_goal",
    });

    expect(view.overallScore).toBeGreaterThanOrEqual(0);
    expect(store.events).toHaveLength(1);
    expect(store.events[0]!.type).toBe("SAVINGS_UPDATED");
    expect(store.events[0]!.source).toBe("savings_goal");
    expect(notifications.some((n) => n.kind === "milestone_completed")).toBe(true);
    expect(analytics.some((a) => a.name === "milestone_completed")).toBe(true);
  });

  it("returns a dashboard view for a stored map", async () => {
    const { service } = makeService();
    await service.create(apprenticeSeed());
    const view = await service.dashboard("map_1");
    expect(view.mapId).toBe("map_1");
    expect(view.dimensions).toHaveLength(6);
    expect(view.focus).toBeDefined();
  });

  it("throws for a missing map", async () => {
    const { service } = makeService();
    await expect(service.dashboard("nope")).rejects.toThrow(/not found/);
  });
});
