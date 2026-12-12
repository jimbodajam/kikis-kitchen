import { DEFAULT_BALANCE } from '../../src/data/balance';
import {
  applyCommand,
  createInitialState,
  tick,
  TICK_MS,
  type Balance,
  type CustomerType,
  type GameEvent,
  type GameState,
  type Party,
  type PartyStatus,
  type TableId,
  type Target,
} from '../../src/sim';

/** A state with spawning switched off, so tests control every party. */
export function quietState(overrides: Partial<Balance> = {}, seed = 1): GameState {
  return createInitialState({
    seed,
    balance: { ...DEFAULT_BALANCE, firstSpawnMs: 1e9, ...overrides },
  });
}

let partyIds = 1000;

export interface PartyOpts {
  size?: number;
  type?: CustomerType;
  status?: PartyStatus;
  hearts?: number;
  tableId?: TableId | null;
  statusTimerMs?: number;
}

/** Add a party directly. If tableId is given the table is marked occupied by it. */
export function addParty(state: GameState, opts: PartyOpts = {}): Party {
  const tableId = opts.tableId ?? null;
  const party: Party = {
    id: partyIds++,
    type: opts.type ?? 'regular',
    size: opts.size ?? 2,
    status: opts.status ?? (tableId ? 'readyToOrder' : 'inLine'),
    hearts: opts.hearts ?? state.balance.maxHearts,
    statusTimerMs: opts.statusTimerMs ?? 0,
    tableId,
    orderId: null,
    arrivedAtMs: state.timeMs,
  };
  state.parties.push(party);
  if (tableId) {
    const t = table(state, tableId);
    t.status = 'occupied';
    t.partyId = party.id;
  }
  return party;
}

export function table(state: GameState, id: TableId) {
  const t = state.tables.find((x) => x.id === id);
  if (!t) throw new Error(`no table ${id}`);
  return t;
}

export const T = (tableId: TableId): Target => ({ kind: 'table', tableId });
export const COUNTER: Target = { kind: 'counter' };
export const TUB: Target = { kind: 'tub' };

/** Tick in TICK_MS steps until pred is true (checked after each step). Returns all events. */
export function runUntil(
  state: GameState,
  pred: (s: GameState, evs: GameEvent[]) => boolean,
  maxMs = 60_000,
): GameEvent[] {
  const all: GameEvent[] = [];
  for (let t = 0; t < maxMs; t += TICK_MS) {
    const evs = tick(state, TICK_MS);
    all.push(...evs);
    if (pred(state, evs)) return all;
  }
  throw new Error('runUntil: condition not met');
}

/** Queue interactions and run until the server is idle. Returns all events. */
export function doActions(state: GameState, ...targets: Target[]): GameEvent[] {
  for (const target of targets) {
    const evs = applyCommand(state, { type: 'interact', target });
    if (evs.length) throw new Error(`interact rejected: ${JSON.stringify(evs)}`);
  }
  return runUntil(state, (s) => s.server.current === null && s.server.queue.length === 0);
}

export function ofType<K extends GameEvent['type']>(
  events: GameEvent[],
  type: K,
): Extract<GameEvent, { type: K }>[] {
  return events.filter((e): e is Extract<GameEvent, { type: K }> => e.type === type);
}
