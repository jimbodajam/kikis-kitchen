import { DEFAULT_BALANCE } from '../data/balance';
import { DEFAULT_LAYOUT } from '../data/layout';
import { createRng } from './rng';
import type { Balance, GameState, Layout } from './types';

export interface CreateStateOptions {
  seed: number;
  balance?: Balance;
  layout?: Layout;
}

export function createInitialState(opts: CreateStateOptions): GameState {
  const balance = opts.balance ?? DEFAULT_BALANCE;
  const layout = opts.layout ?? DEFAULT_LAYOUT;
  return {
    timeMs: 0,
    phase: 'playing',
    tips: 0,
    chain: { kind: null, count: 0 },
    stats: { partiesServed: 0, walkouts: 0, bestChain: 0 },
    parties: [],
    tables: layout.tables.map((t) => ({
      id: t.id,
      capacity: t.capacity,
      status: 'free',
      partyId: null,
    })),
    kitchen: { cooking: [], ready: [] },
    server: {
      pos: { ...layout.serverStart },
      hands: [],
      tickets: [],
      queue: [],
      current: null,
    },
    spawnTimerMs: balance.firstSpawnMs,
    nextPartyId: 1,
    nextOrderId: 1,
    balance,
    layout,
    rng: createRng(opts.seed),
  };
}
