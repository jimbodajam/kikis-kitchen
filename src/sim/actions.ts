import { findParty, findTable, rollDuration } from './helpers';
import type { ActionKind, FizzleReason, GameEvent, GameState, Party, Target } from './types';

/**
 * Resolve what the server does on arriving at a target (after actionDurationMs).
 * The meaning is decided by the target's state now, not when the click was queued.
 */
export function resolveAction(state: GameState, target: Target, events: GameEvent[]): void {
  const fizzle = (reason: FizzleReason): void => {
    events.push({ type: 'actionFizzled', target, reason });
  };
  switch (target.kind) {
    case 'table':
      return resolveTable(state, target, events, fizzle);
    case 'counter':
      return resolveCounter(state, events, fizzle);
    case 'tub':
      return resolveTub(state, events, fizzle);
  }
}

function resolveTable(
  state: GameState,
  target: Extract<Target, { kind: 'table' }>,
  events: GameEvent[],
  fizzle: (r: FizzleReason) => void,
): void {
  const table = findTable(state, target.tableId);
  if (!table) return fizzle('nothingToDo');
  const s = state.server;
  const b = state.balance;

  if (table.status === 'dirty') {
    if (s.hands.length >= b.handsCapacity) return fizzle('handsFull');
    s.hands.push({ kind: 'dirty', fromTableId: table.id });
    table.status = 'free';
    events.push({ type: 'tableCleared', tableId: table.id });
    recordAction(state, 'clear', events);
    return;
  }

  const party = table.partyId !== null ? findParty(state, table.partyId) : undefined;
  if (table.status !== 'occupied' || !party) return fizzle('nothingToDo');

  switch (party.status) {
    case 'readyToOrder': {
      const orderId = state.nextOrderId++;
      party.orderId = orderId;
      party.status = 'waitingForFood';
      restoreHearts(state, party);
      s.tickets.push({ orderId, tableId: table.id });
      events.push({ type: 'orderTaken', partyId: party.id, tableId: table.id, orderId });
      recordAction(state, 'takeOrder', events);
      return;
    }
    case 'waitingForFood': {
      const i = s.hands.findIndex((h) => h.kind === 'dish' && h.orderId === party.orderId);
      if (i < 0) {
        return fizzle(s.hands.some((h) => h.kind === 'dish') ? 'wrongDish' : 'nothingToDo');
      }
      s.hands.splice(i, 1);
      party.status = 'eating';
      party.statusTimerMs = rollDuration(state, b.eatingMs);
      restoreHearts(state, party);
      events.push({ type: 'foodServed', partyId: party.id, tableId: table.id });
      recordAction(state, 'serve', events);
      return;
    }
    case 'readyToPay': {
      // Hearts are restored first, so a last-second collect still earns a little.
      restoreHearts(state, party);
      const amount = tipFor(state, party);
      const chainBonus = recordAction(state, 'collect', events);
      state.tips += amount;
      state.stats.partiesServed++;
      state.parties = state.parties.filter((p) => p.id !== party.id);
      table.status = 'dirty';
      table.partyId = null;
      events.push({ type: 'tipEarned', partyId: party.id, tableId: table.id, amount, chainBonus });
      return;
    }
    default:
      // reading or eating: nothing for the server to do yet.
      return fizzle('nothingToDo');
  }
}

function resolveCounter(
  state: GameState,
  events: GameEvent[],
  fizzle: (r: FizzleReason) => void,
): void {
  const s = state.server;
  const k = state.kitchen;
  const dropped = s.tickets.length;
  for (const t of s.tickets) {
    k.cooking.push({ orderId: t.orderId, tableId: t.tableId, remainingMs: state.balance.cookMs });
  }
  s.tickets = [];
  if (dropped > 0) events.push({ type: 'ordersDropped', count: dropped });

  let picked = 0;
  while (k.ready.length > 0 && s.hands.length < state.balance.handsCapacity) {
    const dish = k.ready.shift()!;
    s.hands.push({ kind: 'dish', orderId: dish.orderId, tableId: dish.tableId });
    events.push({ type: 'foodPickedUp', orderId: dish.orderId, tableId: dish.tableId });
    picked++;
  }

  if (dropped === 0 && picked === 0) {
    return fizzle(k.ready.length > 0 ? 'handsFull' : 'nothingToPickUp');
  }
}

function resolveTub(
  state: GameState,
  events: GameEvent[],
  fizzle: (r: FizzleReason) => void,
): void {
  const s = state.server;
  const count = s.hands.filter((h) => h.kind === 'dirty').length;
  if (count === 0) return fizzle('nothingToDo');
  s.hands = s.hands.filter((h) => h.kind !== 'dirty');
  events.push({ type: 'dishesDropped', count });
}

// ---------------------------------------------------------------------------------------
// Scoring

/** tip = round(baseTipPerPerson * size * (hearts / maxHearts) * tipMultiplier[type]) */
export function tipFor(state: GameState, party: Party): number {
  const b = state.balance;
  const mood = Math.max(0, Math.min(1, party.hearts / b.maxHearts));
  return Math.round(b.baseTipPerPerson * party.size * mood * (b.tipMultiplier[party.type] ?? 1));
}

function restoreHearts(state: GameState, party: Party): void {
  party.hearts = Math.min(state.balance.maxHearts, party.hearts + state.balance.heartsOnService);
}

/**
 * Record a successful table-facing action (takeOrder, serve, collect, clear) for the chain.
 * Same kind as the previous one extends the chain, a different kind restarts it at 1.
 * Counter and tub trips are neutral: they neither extend nor break a chain, and neither do
 * fizzles (none of them call this).
 * Returns the chain bonus earned (already added to state.tips), 0 if none.
 */
function recordAction(state: GameState, kind: ActionKind, events: GameEvent[]): number {
  const c = state.chain;
  if (c.kind === kind) c.count++;
  else {
    c.kind = kind;
    c.count = 1;
  }
  state.stats.bestChain = Math.max(state.stats.bestChain, c.count);
  const b = state.balance;
  if (c.count < b.chainMinLength) return 0;
  const bonus = b.chainBonusPerStep * (c.count - 1);
  state.tips += bonus;
  events.push({ type: 'chainIncreased', kind, count: c.count, bonus });
  return bonus;
}
