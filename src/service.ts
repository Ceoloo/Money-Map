/**
 * Money Map — Service Boundary
 * ------------------------------------------------------------------
 * The seam between the pure engine and the outside world (database, queues,
 * notification delivery, analytics sink). The engine never does I/O; the
 * service injects it via small ports, so the same core runs on a server, an
 * edge function, or in tests with in-memory adapters.
 *
 * This is the API/service boundary called for in the build directive.
 */

import type { MoneyMap, MoneyMapSeed, MilestoneDefinition } from "./domain/types.js";
import type { MoneyMapEvent, MoneyMapEventRecord } from "./domain/events.js";
import {
  applyEvent,
  createMoneyMap,
  recalculate,
  type EngineNotification,
  type EngineOptions,
} from "./engine/moneyMapEngine.js";
import { evaluateMilestones } from "./engine/milestoneEngine.js";
import { toDashboardView, type DashboardView } from "./contracts/ui.js";
import {
  analyticsForApply,
  analyticsForCreate,
  type AnalyticsEvent,
} from "./contracts/analytics.js";
import { DEFAULT_MILESTONES } from "./domain/milestones.js";

// ---- Ports the host must implement ----

export interface MoneyMapStore {
  load(mapId: string): Promise<MoneyMap | null>;
  save(map: MoneyMap): Promise<void>;
  appendEvent(record: MoneyMapEventRecord): Promise<void>;
}

export interface NotificationSink {
  deliver(mapId: string, notifications: EngineNotification[]): Promise<void>;
}

export interface AnalyticsSink {
  track(events: AnalyticsEvent[]): Promise<void>;
}

/** Optional: load an admin-configured milestone catalog per cohort/student. */
export interface CatalogProvider {
  catalogFor(map: MoneyMap): Promise<MilestoneDefinition[]>;
}

export interface MoneyMapServiceDeps {
  store: MoneyMapStore;
  notifications?: NotificationSink;
  analytics?: AnalyticsSink;
  catalog?: CatalogProvider;
  /** Injected clock and id generator for determinism/testing. */
  now?: () => Date;
  newId?: () => string;
}

/**
 * Application service. Orchestrates load -> apply -> persist -> notify ->
 * analytics for every Money Map operation.
 */
export class MoneyMapService {
  constructor(private readonly deps: MoneyMapServiceDeps) {}

  private now(): Date {
    return this.deps.now ? this.deps.now() : new Date();
  }

  private id(): string {
    if (this.deps.newId) return this.deps.newId();
    const g = globalThis as { crypto?: { randomUUID?: () => string } };
    return g.crypto?.randomUUID?.() ?? `evt_${Math.random().toString(36).slice(2)}`;
  }

  private async optionsFor(map: MoneyMap): Promise<EngineOptions> {
    const catalog = this.deps.catalog
      ? await this.deps.catalog.catalogFor(map)
      : DEFAULT_MILESTONES;
    return { catalog, now: this.now() };
  }

  /** Create and persist a new Money Map, emitting creation analytics. */
  async create(seed: MoneyMapSeed): Promise<MoneyMap> {
    const now = this.now();
    const catalog = DEFAULT_MILESTONES;
    const map = createMoneyMap(seed, { now, catalog });
    await this.deps.store.save(map);
    await this.deps.analytics?.track(analyticsForCreate(map));
    return map;
  }

  /**
   * Ingest a domain event: load the map, run the full pipeline, persist the
   * new map, append the event to history, deliver notifications, and emit
   * analytics. Returns the updated dashboard view.
   */
  async ingest(event: MoneyMapEvent): Promise<DashboardView> {
    const before = await this.deps.store.load(event.mapId);
    if (!before) throw new Error(`Money Map not found: ${event.mapId}`);

    const opts = await this.optionsFor(before);
    const result = applyEvent(before, event, opts);

    await this.deps.store.save(result.map);
    await this.deps.store.appendEvent({
      id: this.id(),
      mapId: event.mapId,
      type: event.type,
      payload: event.payload,
      source: event.source,
      occurredAt: event.occurredAt ?? this.now().toISOString(),
      recordedAt: this.now().toISOString(),
    });

    if (result.notifications.length > 0) {
      await this.deps.notifications?.deliver(event.mapId, result.notifications);
    }
    await this.deps.analytics?.track(analyticsForApply(before, event, result));

    return toDashboardView(result.map, result.milestones, this.now());
  }

  /** Read the current dashboard view for a map. */
  async dashboard(mapId: string): Promise<DashboardView> {
    const map = await this.deps.store.load(mapId);
    if (!map) throw new Error(`Money Map not found: ${mapId}`);
    const opts = await this.optionsFor(map);
    const milestones = evaluateMilestones(map, opts.catalog ?? DEFAULT_MILESTONES, this.now());
    return toDashboardView(map, milestones, this.now());
  }

  /**
   * Recompute a map from scratch (e.g. after a catalog change) and persist it.
   * Useful for backfills; does not emit domain analytics.
   */
  async refresh(mapId: string): Promise<MoneyMap> {
    const map = await this.deps.store.load(mapId);
    if (!map) throw new Error(`Money Map not found: ${mapId}`);
    const opts = await this.optionsFor(map);
    const { map: next } = recalculate(map, opts);
    await this.deps.store.save(next);
    return next;
  }
}
