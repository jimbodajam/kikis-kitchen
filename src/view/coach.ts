/**
 * Pure "what should I tap next?" logic for the coaching layer: which targets glow, and the
 * plain-words hint at the bottom of the screen. No Phaser, no DOM: unit tested in tests/view/.
 *
 * A target is actionable when tapping it right now would do something useful AND the server
 * is not already headed there (the current action or a queued one). Already-planned targets
 * have the gold "on my way" outline instead, so the glow always means "this needs you".
 */
import type { GameState, Party, PartyId, TableId, Target } from '../sim';
import { partiesInLine, targetKey } from './geometry';

export type ActionReason =
  /** A free table that a party in line fits: tapping it seats them. */
  | 'seat'
  | 'order'
  | 'serve'
  | 'pay'
  | 'clear'
  /** Order tickets in the apron pocket to drop at the kitchen. */
  | 'drop'
  /** Food on the pass and a free hand to carry it. */
  | 'pickup'
  /** Dirty dishes in hand to drop in the tub. */
  | 'tub';

export interface Actionable {
  target: Target;
  /** Every useful thing a tap here would do (the counter can drop and pick up at once). */
  reasons: ActionReason[];
}

/** Human table number: 't3' -> '3'. */
export function tableNumber(id: TableId): string {
  return id.replace(/^t/, '');
}

function partyAt(state: GameState, tableId: TableId): Party | undefined {
  const t = state.tables.find((x) => x.id === tableId);
  return t?.partyId != null ? state.parties.find((p) => p.id === t.partyId) : undefined;
}

/** Targets the server is already going to (current action plus the queue). */
function plannedKeys(state: GameState): Set<string> {
  const keys = new Set(state.server.queue.map(targetKey));
  if (state.server.current) keys.add(targetKey(state.server.current.target));
  return keys;
}

/**
 * Every target where a tap now would help, in layout order (tables, counter, tub).
 * Empty once the shift has ended.
 */
export function actionableTargets(state: GameState): Actionable[] {
  if (state.phase === 'ended') return [];
  const s = state.server;
  const freeHand = s.hands.length < state.balance.handsCapacity;
  const planned = plannedKeys(state);
  const line = partiesInLine(state);
  const out: Actionable[] = [];
  const add = (target: Target, reasons: ActionReason[]): void => {
    if (reasons.length > 0 && !planned.has(targetKey(target))) out.push({ target, reasons });
  };

  for (const table of state.tables) {
    const reasons: ActionReason[] = [];
    if (table.status === 'free') {
      if (line.some((p) => p.size <= table.capacity)) reasons.push('seat');
    } else if (table.status === 'dirty') {
      if (freeHand) reasons.push('clear');
    } else {
      const party = partyAt(state, table.id);
      if (party?.status === 'readyToOrder') reasons.push('order');
      if (party?.status === 'readyToPay') reasons.push('pay');
      if (
        party?.status === 'waitingForFood' &&
        s.hands.some((h) => h.kind === 'dish' && h.orderId === party.orderId)
      ) {
        reasons.push('serve');
      }
    }
    add({ kind: 'table', tableId: table.id }, reasons);
  }

  const counter: ActionReason[] = [];
  if (s.tickets.length > 0) counter.push('drop');
  if (state.kitchen.ready.length > 0 && freeHand) counter.push('pickup');
  add({ kind: 'counter' }, counter);

  add({ kind: 'tub' }, s.hands.some((h) => h.kind === 'dirty') ? ['tub'] : []);
  return out;
}

export interface Hint {
  text: string;
  /** 'do' = there is a useful tap; 'wait' = nothing to tap, just reassurance. */
  kind: 'do' | 'wait';
  /** What the hint is about, so the view can tell when it changed. */
  key: string;
}

const PRIORITY: ActionReason[] = [
  'serve',
  'pay',
  'order',
  'drop',
  'pickup',
  'seat',
  'clear',
  'tub',
];

/** Sort key among same-reason tables: the unhappiest party first, then table order. */
function moodOf(state: GameState, a: Actionable): number {
  if (a.target.kind !== 'table') return Infinity;
  return partyAt(state, a.target.tableId)?.hearts ?? Infinity;
}

function tableText(reason: ActionReason, n: string, line: Party[]): string {
  switch (reason) {
    case 'serve':
      return `Take the food to table ${n}`;
    case 'pay':
      return `Table ${n} wants to pay. Tap it`;
    case 'order':
      return `Table ${n} is ready to order. Tap it`;
    case 'clear':
      return `Table ${n} is dirty. Tap it to clear the dishes`;
    default:
      return line.length > 1
        ? 'Guests are waiting! Tap a glowing table to seat them'
        : 'Guests are waiting! Tap a table to seat them';
  }
}

/**
 * The single most useful thing to do next, in plain words. `selection` is the party in line
 * the player has picked (view state), if any.
 */
export function nextHint(state: GameState, selection: PartyId | null = null): Hint | null {
  if (state.phase === 'ended') return null;

  const selected = selection !== null ? state.parties.find((p) => p.id === selection) : undefined;
  if (selected?.status === 'inLine') {
    const fits = state.tables.some((t) => t.status === 'free' && t.capacity >= selected.size);
    return fits
      ? { text: 'Now tap a glowing table to seat them', kind: 'do', key: 'seat-selected' }
      : {
          text: `No free table fits ${selected.size} yet. Tap them again to cancel`,
          kind: 'do',
          key: 'seat-none',
        };
  }

  const actionable = actionableTargets(state);
  const s = state.server;
  const handsFull = s.hands.length >= state.balance.handsCapacity;
  const line = partiesInLine(state);

  // Full hands of dirty dishes block everything else that needs a hand: unload first.
  const order = handsFull ? (['serve', 'tub', ...PRIORITY] as ActionReason[]) : PRIORITY;
  for (const reason of order) {
    const hits = actionable
      .filter((a) => a.reasons.includes(reason))
      .sort((a, b) => moodOf(state, a) - moodOf(state, b));
    const top = hits[0];
    if (!top) continue;
    const t = top.target;
    if (t.kind === 'table') {
      const n = tableNumber(t.tableId);
      return {
        text: tableText(reason, n, line),
        kind: 'do',
        key: reason === 'seat' ? 'seat' : `${reason}:${t.tableId}`,
      };
    }
    if (reason === 'drop') {
      const n = s.tickets.length;
      const what = n === 1 ? 'the order' : `${n} orders`;
      return { text: `Take ${what} to the kitchen. Tap it`, kind: 'do', key: 'drop' };
    }
    if (reason === 'pickup') {
      return { text: "Food's ready! Tap the kitchen to pick it up", kind: 'do', key: 'pickup' };
    }
    return { text: 'Drop the dirty dishes in the tub', kind: 'do', key: 'tub' };
  }

  return waitHint(state, line);
}

/** Nothing to tap: say what everyone is waiting for, so a pause never feels like a bug. */
function waitHint(state: GameState, line: Party[]): Hint | null {
  const s = state.server;
  if (s.current || s.queue.length > 0) {
    return { text: 'On the way! Tap more things to plan ahead', kind: 'wait', key: 'busy' };
  }
  if (line.length > 0) {
    // Nobody fits a free table yet: one has to finish, or be cleared, first.
    return { text: 'Guests are waiting for a table to free up', kind: 'wait', key: 'line' };
  }
  const has = (status: Party['status']) => state.parties.some((p) => p.status === status);
  if (state.kitchen.cooking.length > 0 && !has('readyToOrder')) {
    return { text: 'The kitchen is cooking…', kind: 'wait', key: 'cooking' };
  }
  if (has('reading')) return { text: 'Guests are reading the menu…', kind: 'wait', key: 'reading' };
  if (has('eating'))
    return { text: 'Guests are enjoying their food…', kind: 'wait', key: 'eating' };
  if (state.phase === 'closing') {
    return { text: 'All done! Waiting for the last guests', kind: 'wait', key: 'closing' };
  }
  if (state.parties.length === 0) {
    return { text: 'Guests will come in through the door soon', kind: 'wait', key: 'empty' };
  }
  return null;
}

/** Whether the hint bar should show, given the player's history and how idle they are. */
export function shouldShowHint(opts: {
  hint: Hint | null;
  hintsOn: boolean;
  firstShift: boolean;
  /** How long something has been actionable without a useful tap. */
  idleMs: number;
  stuckAfterMs?: number;
}): boolean {
  const { hint, hintsOn, firstShift, idleMs, stuckAfterMs = 6000 } = opts;
  if (!hint || !hintsOn) return false;
  if (firstShift) return true;
  return hint.kind === 'do' && idleMs >= stuckAfterMs;
}
