import { resolveAction } from './actions';
import { clamp, getLine, getServiceSpot } from './helpers';
import type { CustomerType, GameEvent, GameState, Party } from './types';

/** Fixed simulation step used by the view's accumulator. tick() also sub-steps by this. */
export const TICK_MS = 50;

/**
 * Advance the simulation by dtMs (mutates state). Returns events produced.
 * Any dtMs is accepted: it is split internally into steps of at most TICK_MS. Steps stop
 * exactly at balance.shiftLengthMs (the door closes) and at the overtime cap
 * (shiftLengthMs + closingMaxMs). Non-finite or non-positive dt does nothing.
 *
 * Soft close: at shiftLengthMs the phase becomes 'closing' (doorClosed). Line parties go home
 * (not walkouts) and nothing spawns. Seated parties carry on as normal, and the shift ends
 * (shiftEnded, phase 'ended') once no seated party remains or the overtime cap is reached.
 *
 * Order within one step: shift timer, spawning (playing only), party timers + heart drain
 * (walkouts), cooking, server (move / perform / resolve / pop next), close / end checks.
 */
export function tick(state: GameState, dtMs: number): GameEvent[] {
  const events: GameEvent[] = [];
  if (state.phase === 'ended' || !Number.isFinite(dtMs) || dtMs <= 0) return events;

  let remaining = dtMs;
  // A shift with no time on the clock (or a hand-made state) closes before stepping.
  updateShiftPhase(state, events);
  while (remaining > 0 && isRunning(state)) {
    const b = state.balance;
    const boundary = state.phase === 'playing' ? b.shiftLengthMs : b.shiftLengthMs + b.closingMaxMs;
    const step = Math.min(TICK_MS, remaining, Math.max(boundary - state.timeMs, 0));
    remaining -= step;
    step_(state, step, events);
    updateShiftPhase(state, events);
  }
  return events;
}

/** A function, so TS does not narrow state.phase across calls that mutate it. */
function isRunning(state: GameState): boolean {
  return state.phase !== 'ended';
}

/** playing -> closing at shiftLengthMs; closing -> ended when the room is empty or at the cap. */
function updateShiftPhase(state: GameState, events: GameEvent[]): void {
  const b = state.balance;
  if (state.phase === 'playing' && state.timeMs >= b.shiftLengthMs) closeDoor(state, events);
  if (state.phase !== 'closing') return;
  const anyoneSeated = state.parties.some((p) => p.status !== 'inLine');
  if (anyoneSeated && state.timeMs < b.shiftLengthMs + b.closingMaxMs) return;
  state.phase = 'ended';
  events.push({
    type: 'shiftEnded',
    tips: state.tips,
    goal: b.tipsGoal,
    stats: { ...state.stats },
  });
}

/** The timer ran out: shut the door and send the line home (not counted as walkouts). */
function closeDoor(state: GameState, events: GameEvent[]): void {
  const before = state.parties.length;
  state.parties = state.parties.filter((p) => p.status !== 'inLine');
  state.phase = 'closing';
  events.push({ type: 'doorClosed', partiesSentHome: before - state.parties.length });
}

function step_(state: GameState, dt: number, events: GameEvent[]): void {
  state.timeMs += dt;
  if (state.phase === 'playing') updateSpawning(state, dt, events);
  updateParties(state, dt, events);
  updateKitchen(state, dt, events);
  updateServer(state, dt, events);
}

// ---------------------------------------------------------------------------------------
// Spawning

/** Current spawn interval: linear from spawnIntervalMs.start to .end across the shift. */
export function spawnIntervalAt(state: GameState, timeMs: number): number {
  const { start, end } = state.balance.spawnIntervalMs;
  const t = clamp(timeMs / state.balance.shiftLengthMs, 0, 1);
  return start + (end - start) * t;
}

function updateSpawning(state: GameState, dt: number, events: GameEvent[]): void {
  state.spawnTimerMs -= dt;
  if (state.spawnTimerMs > 0) return;
  // Reset the timer whether or not anyone arrives: a full line simply skips this spawn.
  state.spawnTimerMs += spawnIntervalAt(state, state.timeMs);
  if (state.spawnTimerMs <= 0) state.spawnTimerMs = spawnIntervalAt(state, state.timeMs);
  if (getLine(state).length >= state.balance.maxLineLength) return;

  const party: Party = {
    id: state.nextPartyId++,
    type: rollType(state),
    size: rollSize(state),
    status: 'inLine',
    hearts: state.balance.maxHearts,
    statusTimerMs: 0,
    tableId: null,
    orderId: null,
    arrivedAtMs: state.timeMs,
  };
  state.parties.push(party);
  events.push({ type: 'partyArrived', partyId: party.id });
}

function rollSize(state: GameState): number {
  const weights = state.balance.partySizeWeights;
  const total = weights.reduce((a, b) => a + b, 0);
  let r = state.rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i] ?? 0;
    if (r < 0) return i + 1;
  }
  return weights.length;
}

function rollType(state: GameState): CustomerType {
  return state.rng() < state.balance.hurriedChance ? 'hurried' : 'regular';
}

// ---------------------------------------------------------------------------------------
// Party timers, heart drain, walkouts

function updateParties(state: GameState, dt: number, events: GameEvent[]): void {
  const b = state.balance;
  const walkouts: Party[] = [];
  for (const p of state.parties) {
    if (p.status === 'reading' || p.status === 'eating') {
      p.statusTimerMs -= dt;
      if (p.statusTimerMs <= 0) {
        p.statusTimerMs = 0;
        p.status = p.status === 'reading' ? 'readyToOrder' : 'readyToPay';
        const tableId = p.tableId ?? '';
        events.push(
          p.status === 'readyToOrder'
            ? { type: 'partyReadyToOrder', partyId: p.id, tableId }
            : { type: 'partyReadyToPay', partyId: p.id, tableId },
        );
        continue; // drain starts next step
      }
    }
    const drain = (b.heartDrainPerSec[p.status] ?? 0) * (b.drainMultiplier[p.type] ?? 1);
    if (drain <= 0) continue;
    p.hearts = Math.max(0, p.hearts - (drain * dt) / 1000);
    if (p.hearts <= 0) walkouts.push(p);
  }
  for (const p of walkouts) walkOut(state, p, events);
}

/**
 * A party at 0 hearts leaves without tipping. Their table goes 'dirty' if they had been
 * served, else 'free'. Anything belonging to their order is thrown away: the ticket in the
 * apron, the order cooking or waiting on the counter, and the plate in the server's hands
 * (the plate simply vanishes; it does not need to go to the tub).
 */
function walkOut(state: GameState, party: Party, events: GameEvent[]): void {
  const table = party.tableId ? state.tables.find((t) => t.id === party.tableId) : undefined;
  if (table && table.partyId === party.id) {
    const hadFood = party.status === 'eating' || party.status === 'readyToPay';
    table.status = hadFood ? 'dirty' : 'free';
    table.partyId = null;
  }
  const orderId = party.orderId;
  if (orderId !== null) {
    const s = state.server;
    s.tickets = s.tickets.filter((t) => t.orderId !== orderId);
    s.hands = s.hands.filter((h) => h.kind !== 'dish' || h.orderId !== orderId);
    state.kitchen.cooking = state.kitchen.cooking.filter((c) => c.orderId !== orderId);
    state.kitchen.ready = state.kitchen.ready.filter((r) => r.orderId !== orderId);
  }
  state.parties = state.parties.filter((p) => p.id !== party.id);
  state.stats.walkouts++;
  events.push({ type: 'partyWalkedOut', partyId: party.id, tableId: party.tableId });
}

// ---------------------------------------------------------------------------------------
// Kitchen

function updateKitchen(state: GameState, dt: number, events: GameEvent[]): void {
  const k = state.kitchen;
  if (k.cooking.length === 0) return;
  const stillCooking = [];
  for (const c of k.cooking) {
    c.remainingMs -= dt;
    if (c.remainingMs <= 0) {
      k.ready.push({ orderId: c.orderId, tableId: c.tableId });
      events.push({ type: 'foodReady', orderId: c.orderId, tableId: c.tableId });
    } else {
      stillCooking.push(c);
    }
  }
  k.cooking = stillCooking;
}

// ---------------------------------------------------------------------------------------
// Server

function updateServer(state: GameState, dt: number, events: GameEvent[]): void {
  const s = state.server;
  if (!s.current) startNext(state, events);
  const cur = s.current;
  if (!cur) return;

  if (cur.phase === 'walking') {
    const spot = getServiceSpot(state, cur.target);
    if (!spot) {
      // Unknown table (should be rejected at the command): drop the action.
      s.current = null;
      return;
    }
    const dx = spot.x - s.pos.x;
    const dy = spot.y - s.pos.y;
    const dist = Math.hypot(dx, dy);
    const stepPx = (state.balance.serverSpeedPxPerSec * dt) / 1000;
    if (dist <= stepPx) {
      s.pos = { x: spot.x, y: spot.y };
      cur.phase = 'performing';
      cur.remainingMs = state.balance.actionDurationMs;
    } else {
      s.pos = { x: s.pos.x + (dx / dist) * stepPx, y: s.pos.y + (dy / dist) * stepPx };
    }
    return;
  }

  cur.remainingMs -= dt;
  if (cur.remainingMs > 0) return;
  s.current = null;
  resolveAction(state, cur.target, events);
  startNext(state, events);
}

function startNext(state: GameState, events: GameEvent[]): void {
  const s = state.server;
  const next = s.queue.shift();
  if (!next) return;
  s.current = { target: next, phase: 'walking', remainingMs: 0 };
  events.push({ type: 'actionStarted', target: next });
}
