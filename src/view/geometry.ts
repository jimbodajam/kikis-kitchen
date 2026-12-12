/**
 * Pure view geometry shared by the renderers and the input hit-test.
 * No Phaser here, so it can be unit tested in Node.
 */
import type { GameState, Party, PartyId, Table, Target, Vec2 } from '../sim';

export interface Rect {
  /** Centre. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Drawn size of a table by capacity. */
export function tableSize(capacity: number): { w: number; h: number } {
  return capacity <= 2 ? { w: 120, h: 76 } : { w: 168, h: 88 };
}

/** Tap area of a table: the table plus its chairs and the party sitting at it. */
export function tableHitRect(state: GameState, table: Table): Rect {
  const tl = state.layout.tables.find((t) => t.id === table.id);
  const pos = tl?.pos ?? { x: 0, y: 0 };
  const s = tableSize(table.capacity);
  return { x: pos.x, y: pos.y - 10, w: s.w + 80, h: s.h + 110 };
}

/** Chair centres relative to the table centre, one per seat. */
export function chairOffsets(capacity: number): Vec2[] {
  if (capacity <= 2) {
    return [
      { x: -78, y: 0 },
      { x: 78, y: 0 },
    ];
  }
  return [
    { x: -104, y: -22 },
    { x: 104, y: -22 },
    { x: -104, y: 24 },
    { x: 104, y: 24 },
  ];
}

/** Member positions for a party standing (in line or walking), relative to its centre. */
export function clusterOffsets(size: number): Vec2[] {
  switch (size) {
    case 1:
      return [{ x: 0, y: 0 }];
    case 2:
      return [
        { x: -19, y: 0 },
        { x: 19, y: 0 },
      ];
    case 3:
      return [
        { x: -20, y: -11 },
        { x: 20, y: -11 },
        { x: 0, y: 19 },
      ];
    default:
      return [
        { x: -19, y: -16 },
        { x: 19, y: -16 },
        { x: -19, y: 18 },
        { x: 19, y: 18 },
      ];
  }
}

export const COUNTER_SIZE = { w: 200, h: 110 };
export const TUB_SIZE = { w: 120, h: 96 };
/** Half the tap height/width of a party standing in line (line slots are 120px apart). */
export const LINE_PARTY_HIT = { w: 150, h: 112 };

export function counterHitRect(state: GameState): Rect {
  const p = state.layout.counter.pos;
  return { x: p.x, y: p.y, w: COUNTER_SIZE.w + 20, h: COUNTER_SIZE.h + 30 };
}

export function tubHitRect(state: GameState): Rect {
  const p = state.layout.tub.pos;
  return { x: p.x, y: p.y, w: TUB_SIZE.w + 40, h: TUB_SIZE.h + 40 };
}

/** Parties waiting in line, front of the line first (by arrival time, then id). */
export function partiesInLine(state: GameState): Party[] {
  return state.parties
    .filter((p) => p.status === 'inLine')
    .sort((a, b) => a.arrivedAtMs - b.arrivedAtMs || a.id - b.id);
}

/**
 * Where a party should be drawn: its line slot, or its table. Parties past the last
 * line slot queue up just outside the door.
 */
export function partyHomePos(state: GameState, party: Party): Vec2 {
  if (party.tableId !== null) {
    const tl = state.layout.tables.find((t) => t.id === party.tableId);
    if (tl) return { ...tl.pos };
  }
  const idx = partiesInLine(state).findIndex((p) => p.id === party.id);
  const slots = state.layout.lineSlots;
  const slot = slots[Math.max(0, Math.min(idx, slots.length - 1))];
  if (idx >= 0 && idx < slots.length && slot) return { ...slot };
  return { ...state.layout.door };
}

/** Line slot rect for a party in line, or null if it is not in a slot. */
export function linePartyHitRect(state: GameState, partyId: PartyId): Rect | null {
  const idx = partiesInLine(state).findIndex((p) => p.id === partyId);
  const slot = state.layout.lineSlots[idx];
  if (idx < 0 || !slot) return null;
  return { x: slot.x, y: slot.y, w: LINE_PARTY_HIT.w, h: LINE_PARTY_HIT.h };
}

/** Centre of the thing a target refers to (not the service spot). */
export function targetPos(state: GameState, target: Target): Vec2 {
  switch (target.kind) {
    case 'table': {
      const tl = state.layout.tables.find((t) => t.id === target.tableId);
      return tl ? { ...tl.pos } : { x: 0, y: 0 };
    }
    case 'counter':
      return { ...state.layout.counter.pos };
    case 'tub':
      return { ...state.layout.tub.pos };
  }
}

export function targetKey(target: Target): string {
  return target.kind === 'table' ? `table:${target.tableId}` : target.kind;
}

export function sameTarget(a: Target, b: Target): boolean {
  return targetKey(a) === targetKey(b);
}

export function rectContains(r: Rect, x: number, y: number): boolean {
  return Math.abs(x - r.x) <= r.w / 2 && Math.abs(y - r.y) <= r.h / 2;
}

/** HUD buttons live in logical space too, so the hit-test can see them. */
export type HudButtonId = 'clearQueue' | 'pause' | 'help' | 'hints';

export const HUD_BUTTONS: Record<HudButtonId, Rect> = {
  clearQueue: { x: 900, y: 682, w: 200, h: 56 },
  pause: { x: 1230, y: 32, w: 64, h: 52 },
  help: { x: 1160, y: 32, w: 60, h: 52 },
  hints: { x: 1046, y: 32, w: 140, h: 52 },
};
