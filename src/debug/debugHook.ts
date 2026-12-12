/**
 * Dev/test debug hook: exposes `window.__kiki` so Playwright (and Claude) can inspect and drive
 * the game. It never imports Phaser and never reaches into scenes; the scene hands it the
 * capabilities it needs through `DebugHookApi`.
 *
 * Wiring (from the Shift scene, once the sim state exists):
 *
 *   const debug = installDebugHook({
 *     getState: () => this.state,
 *     issue: (cmd) => this.applyAndHandle(cmd),   // apply + feed events to the view
 *     advance: (ms) => this.stepSim(ms),          // tick synchronously in TICK_MS steps + feed view
 *     setTimeScale: (n) => { this.timeScale = n }, // 0 must pause real-time ticking
 *   });
 *   // In the frame loop / input handler, after the sim produces events on its own:
 *   debug?.recordEvents(events);
 *   // On scene shutdown:
 *   debug?.uninstall();
 */
import type { Command, GameEvent, GameState, HandItem, PartyStatus, Vec2 } from '../sim';

/** Capabilities the scene provides. Events returned by issue/advance are logged by the hook. */
export interface DebugHookApi {
  /** Live reference to the current sim state. */
  getState(): GameState;
  /** Apply a command exactly as player input would, returning the events it produced. */
  issue(cmd: Command): GameEvent[];
  /** Tick the sim synchronously by `ms` (in fixed steps), returning all events produced. */
  advance(ms: number): GameEvent[];
  /** Real-time speed multiplier. 1 = normal, 0 = paused (only `advance` moves time). */
  setTimeScale(n: number): void;
}

export interface DebugSnapshot {
  timeMs: number;
  phase: GameState['phase'];
  tips: number;
  chain: { kind: string | null; count: number };
  parties: {
    id: number;
    type: string;
    size: number;
    status: PartyStatus;
    hearts: number;
    tableId: string | null;
    orderId: number | null;
  }[];
  tables: { id: string; capacity: number; status: string; partyId: number | null }[];
  server: {
    pos: Vec2;
    hands: HandItem[];
    tickets: number;
    queueLength: number;
    busy: boolean;
  };
  kitchen: { cooking: number; ready: number; readyOrderIds: number[] };
}

/** What `window.__kiki` looks like. */
export interface KikiDebug {
  getState(): GameState;
  snapshot(): DebugSnapshot;
  issue(cmd: Command): GameEvent[];
  setTimeScale(n: number): void;
  advance(ms: number): GameEvent[];
  /** Rolling log of the most recent events (oldest first). Same array instance for its lifetime. */
  readonly events: GameEvent[];
}

export interface DebugHookHandle {
  /** Log events the sim produced outside the hook (frame-loop ticks, pointer input). */
  recordEvents(events: readonly GameEvent[]): void;
  /** Remove `window.__kiki`. */
  uninstall(): void;
}

declare global {
  interface Window {
    __kiki?: KikiDebug;
  }
}

export const EVENT_LOG_LIMIT = 200;

/** JSON-safe summary of the state (no rng, balance or layout; copies, never live references). */
export function makeSnapshot(state: GameState): DebugSnapshot {
  return {
    timeMs: state.timeMs,
    phase: state.phase,
    tips: state.tips,
    chain: { kind: state.chain.kind, count: state.chain.count },
    parties: state.parties.map((p) => ({
      id: p.id,
      type: p.type,
      size: p.size,
      status: p.status,
      hearts: p.hearts,
      tableId: p.tableId,
      orderId: p.orderId,
    })),
    tables: state.tables.map((t) => ({
      id: t.id,
      capacity: t.capacity,
      status: t.status,
      partyId: t.partyId,
    })),
    server: {
      pos: { x: state.server.pos.x, y: state.server.pos.y },
      hands: state.server.hands.map((h) => ({ ...h })),
      tickets: state.server.tickets.length,
      queueLength: state.server.queue.length,
      busy: state.server.current !== null,
    },
    kitchen: {
      cooking: state.kitchen.cooking.length,
      ready: state.kitchen.ready.length,
      readyOrderIds: state.kitchen.ready.map((t) => t.orderId),
    },
  };
}

/** Append events to `log` in place, dropping the oldest so it never exceeds `limit`. */
export function pushEvents(
  log: GameEvent[],
  events: readonly GameEvent[],
  limit = EVENT_LOG_LIMIT,
): void {
  log.push(...events);
  const excess = log.length - limit;
  if (excess > 0) log.splice(0, excess);
}

/** The hook is on in dev builds, or in any build when the URL query has `debug=1`. */
/** Dev builds or `?debug=1` enable the hook; `?debug=0` forces it off (to test the real player path). */
export function isDebugEnabled(isDev: boolean, search: string): boolean {
  const flag = new URLSearchParams(search).get('debug');
  if (flag === '0') return false;
  return isDev || flag === '1';
}

export interface InstallOptions {
  /** Override the enable check (tests). Defaults to dev build or `?debug=1`. */
  enabled?: boolean;
  /** Object to install `__kiki` on. Defaults to `globalThis` (the window in a browser). */
  target?: { __kiki?: KikiDebug };
  eventLogLimit?: number;
}

/**
 * Install `window.__kiki` when debugging is enabled. Returns null (and installs nothing) otherwise,
 * so callers use `handle?.recordEvents(...)`.
 */
export function installDebugHook(
  api: DebugHookApi,
  opts: InstallOptions = {},
): DebugHookHandle | null {
  const enabled =
    opts.enabled ??
    isDebugEnabled(import.meta.env.DEV, typeof location === 'undefined' ? '' : location.search);
  if (!enabled) return null;

  const target = opts.target ?? (globalThis as { __kiki?: KikiDebug });
  const limit = opts.eventLogLimit ?? EVENT_LOG_LIMIT;
  const events: GameEvent[] = [];
  const record = (evs: readonly GameEvent[]): void => pushEvents(events, evs, limit);

  const kiki: KikiDebug = {
    getState: () => api.getState(),
    snapshot: () => makeSnapshot(api.getState()),
    issue: (cmd) => {
      const evs = api.issue(cmd);
      record(evs);
      return evs;
    },
    advance: (ms) => {
      if (!Number.isFinite(ms) || ms < 0) throw new Error(`advance: bad ms ${ms}`);
      const evs = api.advance(ms);
      record(evs);
      return evs;
    },
    setTimeScale: (n) => {
      if (!Number.isFinite(n) || n < 0) throw new Error(`setTimeScale: bad scale ${n}`);
      api.setTimeScale(n);
    },
    events,
  };
  target.__kiki = kiki;

  return {
    recordEvents: record,
    uninstall: () => {
      if (target.__kiki === kiki) delete target.__kiki;
    },
  };
}
