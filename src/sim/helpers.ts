import { randInt } from './rng';
import type { GameState, Party, PartyId, Table, TableId, Target, Vec2 } from './types';

/** Parties waiting in line, front of the line first. */
export function getLine(state: GameState): Party[] {
  return state.parties
    .filter((p) => p.status === 'inLine')
    .sort((a, b) => a.arrivedAtMs - b.arrivedAtMs || a.id - b.id);
}

export function findParty(state: GameState, id: PartyId): Party | undefined {
  return state.parties.find((p) => p.id === id);
}

export function findTable(state: GameState, id: TableId): Table | undefined {
  return state.tables.find((t) => t.id === id);
}

/** Where the server stands to interact with a target, or null for an unknown table. */
export function getServiceSpot(state: GameState, target: Target): Vec2 | null {
  switch (target.kind) {
    case 'counter':
      return state.layout.counter.serviceSpot;
    case 'tub':
      return state.layout.tub.serviceSpot;
    case 'table':
      return state.layout.tables.find((t) => t.id === target.tableId)?.serviceSpot ?? null;
  }
}

export function targetsEqual(a: Target, b: Target): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind !== 'table' || (b.kind === 'table' && a.tableId === b.tableId);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Roll a duration in [min, max] ms via state.rng (all sim randomness goes through it). */
export function rollDuration(state: GameState, range: readonly [number, number]): number {
  return randInt(state.rng, range[0], range[1]);
}
