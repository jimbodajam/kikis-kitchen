import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '../../src/data/balance';
import {
  applyCommand,
  createInitialState,
  getLine,
  spawnIntervalAt,
  tick,
  tipFor,
  TICK_MS,
  type Balance,
  type GameState,
  type PartyStatus,
} from '../../src/sim';
import {
  addParty,
  COUNTER,
  doActions,
  ofType,
  quietState,
  runUntil,
  T,
  table,
  TUB,
} from './fixtures';

const NO_DRAIN: Balance['heartDrainPerSec'] = {
  inLine: 0,
  reading: 0,
  readyToOrder: 0,
  waitingForFood: 0,
  eating: 0,
  readyToPay: 0,
};
/** No drain, and a fixed tip rate of $3/person so the tip arithmetic below stays readable. */
const calm = (o: Partial<Balance> = {}) =>
  quietState({ heartDrainPerSec: NO_DRAIN, baseTipPerPerson: 3, ...o });

describe('tick basics', () => {
  it('advances time and ignores bad dt', () => {
    const s = quietState();
    tick(s, 120);
    expect(s.timeMs).toBe(120);
    for (const dt of [0, -5, NaN, Infinity]) expect(tick(s, dt)).toEqual([]);
    expect(s.timeMs).toBe(120);
  });

  it('a big dt gives the same result as many small ones', () => {
    const a = createInitialState({ seed: 9 });
    const b = createInitialState({ seed: 9 });
    tick(a, 20_000);
    for (let i = 0; i < 20_000 / TICK_MS; i++) tick(b, TICK_MS);
    expect(JSON.stringify({ ...a, rng: 0 })).toBe(JSON.stringify({ ...b, rng: 0 }));
  });
});

describe('party lifecycle', () => {
  it('runs the full loop: seat, order, cook, serve, eat, pay, clear, tub', () => {
    const s = calm();
    const p = addParty(s, { size: 2 });
    applyCommand(s, { type: 'seat', partyId: p.id, tableId: 't1' });

    let evs = runUntil(s, () => p.status === 'readyToOrder');
    expect(ofType(evs, 'partyReadyToOrder')).toEqual([
      { type: 'partyReadyToOrder', partyId: p.id, tableId: 't1' },
    ]);

    evs = doActions(s, T('t1'));
    expect(p.status).toBe('waitingForFood');
    expect(p.orderId).not.toBeNull();
    expect(s.server.tickets).toEqual([{ orderId: p.orderId, tableId: 't1' }]);
    expect(ofType(evs, 'orderTaken')).toHaveLength(1);
    expect(ofType(evs, 'actionStarted')).toEqual([{ type: 'actionStarted', target: T('t1') }]);

    evs = doActions(s, COUNTER);
    expect(ofType(evs, 'ordersDropped')).toEqual([{ type: 'ordersDropped', count: 1 }]);
    expect(s.server.tickets).toEqual([]);
    expect(s.kitchen.cooking).toHaveLength(1);

    evs = runUntil(s, () => s.kitchen.ready.length > 0);
    expect(ofType(evs, 'foodReady')).toEqual([
      { type: 'foodReady', orderId: p.orderId, tableId: 't1' },
    ]);

    evs = doActions(s, COUNTER);
    expect(ofType(evs, 'foodPickedUp')).toHaveLength(1);
    expect(s.server.hands).toEqual([{ kind: 'dish', orderId: p.orderId, tableId: 't1' }]);

    evs = doActions(s, T('t1'));
    expect(p.status).toBe('eating');
    expect(s.server.hands).toEqual([]);
    expect(ofType(evs, 'foodServed')).toHaveLength(1);

    evs = runUntil(s, () => p.status === 'readyToPay');
    expect(ofType(evs, 'partyReadyToPay')).toHaveLength(1);

    evs = doActions(s, T('t1'));
    const [tip] = ofType(evs, 'tipEarned');
    expect(tip).toMatchObject({ partyId: p.id, tableId: 't1', amount: 6, chainBonus: 0 });
    expect(s.parties).toEqual([]);
    expect(table(s, 't1')).toMatchObject({ status: 'dirty', partyId: null });
    expect(s.stats.partiesServed).toBe(1);

    evs = doActions(s, T('t1'));
    expect(ofType(evs, 'tableCleared')).toEqual([{ type: 'tableCleared', tableId: 't1' }]);
    expect(table(s, 't1').status).toBe('free');
    expect(s.server.hands).toEqual([{ kind: 'dirty', fromTableId: 't1' }]);

    evs = doActions(s, TUB);
    expect(ofType(evs, 'dishesDropped')).toEqual([{ type: 'dishesDropped', count: 1 }]);
    expect(s.server.hands).toEqual([]);
  });

  it('reading and eating timers are within their configured ranges', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = calm();
      s.rng = createInitialState({ seed }).rng;
      const p = addParty(s, { tableId: 't1', status: 'waitingForFood' });
      p.orderId = 1;
      s.server.hands.push({ kind: 'dish', orderId: 1, tableId: 't1' });
      doActions(s, T('t1'));
      const [min, max] = s.balance.eatingMs;
      expect(p.status).toBe('eating');
      expect(p.statusTimerMs).toBeGreaterThanOrEqual(min);
      expect(p.statusTimerMs).toBeLessThanOrEqual(max);
    }
  });
});

describe('server movement', () => {
  it('walks at serverSpeedPxPerSec, then performs for actionDurationMs', () => {
    const s = calm();
    const start = { ...s.server.pos };
    const spot = s.layout.counter.serviceSpot;
    const dist = Math.hypot(spot.x - start.x, spot.y - start.y);
    applyCommand(s, { type: 'interact', target: COUNTER });
    tick(s, 100);
    const moved = Math.hypot(s.server.pos.x - start.x, s.server.pos.y - start.y);
    expect(dist).toBeGreaterThan(moved);
    expect(moved).toBeCloseTo(s.balance.serverSpeedPxPerSec / 10, 5);
    const evs = runUntil(s, (st) => st.server.current?.phase === 'performing');
    expect(s.server.pos).toEqual(spot);
    expect(evs.some((e) => e.type === 'actionFizzled')).toBe(false);
    const t0 = s.timeMs;
    runUntil(s, (st) => st.server.current === null);
    expect(s.timeMs - t0).toBeGreaterThanOrEqual(s.balance.actionDurationMs - TICK_MS);
    expect(s.timeMs - t0).toBeLessThanOrEqual(s.balance.actionDurationMs + TICK_MS);
  });

  it('works through the queue in order', () => {
    const s = calm();
    const evs = doActions(s, TUB, COUNTER, T('t2'));
    expect(ofType(evs, 'actionStarted').map((e) => e.target)).toEqual([TUB, COUNTER, T('t2')]);
    expect(s.server.pos).toEqual(s.layout.tables[1]!.serviceSpot);
  });
});

describe('fizzles', () => {
  const fizzleOf = (s: GameState, ...targets: Parameters<typeof doActions>[1][]) =>
    ofType(doActions(s, ...targets), 'actionFizzled').map((e) => e.reason);

  it('nothingToDo at a free table, a reading table and an eating table', () => {
    const s = calm();
    addParty(s, { tableId: 't2', status: 'reading', statusTimerMs: 1e9 });
    addParty(s, { tableId: 't3', status: 'eating', statusTimerMs: 1e9 });
    expect(fizzleOf(s, T('t1'), T('t2'), T('t3'))).toEqual([
      'nothingToDo',
      'nothingToDo',
      'nothingToDo',
    ]);
  });

  it('nothingToDo when serving a waiting table empty-handed; wrongDish with another dish', () => {
    const s = calm();
    const p = addParty(s, { tableId: 't1', status: 'waitingForFood' });
    p.orderId = 50;
    expect(fizzleOf(s, T('t1'))).toEqual(['nothingToDo']);
    s.server.hands.push({ kind: 'dish', orderId: 51, tableId: 't2' });
    expect(fizzleOf(s, T('t1'))).toEqual(['wrongDish']);
    expect(p.status).toBe('waitingForFood');
    expect(s.server.hands).toHaveLength(1);
  });

  it('handsFull when clearing a dirty table with full hands', () => {
    const s = calm();
    table(s, 't1').status = 'dirty';
    s.server.hands.push({ kind: 'dirty', fromTableId: 't2' }, { kind: 'dirty', fromTableId: 't3' });
    expect(fizzleOf(s, T('t1'))).toEqual(['handsFull']);
    expect(table(s, 't1').status).toBe('dirty');
  });

  it('counter: nothingToPickUp when empty, handsFull when dishes wait but hands are full', () => {
    const s = calm();
    expect(fizzleOf(s, COUNTER)).toEqual(['nothingToPickUp']);
    s.kitchen.ready.push({ orderId: 7, tableId: 't1' });
    s.server.hands.push({ kind: 'dirty', fromTableId: 't2' }, { kind: 'dirty', fromTableId: 't3' });
    expect(fizzleOf(s, COUNTER)).toEqual(['handsFull']);
    expect(s.kitchen.ready).toHaveLength(1);
  });

  it('tub: nothingToDo without dirty dishes (plates stay in hand)', () => {
    const s = calm();
    s.server.hands.push({ kind: 'dish', orderId: 3, tableId: 't1' });
    expect(fizzleOf(s, TUB)).toEqual(['nothingToDo']);
    expect(s.server.hands).toHaveLength(1);
  });
});

describe('hands capacity', () => {
  it('picks up only as many dishes as hands allow, oldest first', () => {
    const s = calm();
    s.kitchen.ready.push(
      { orderId: 1, tableId: 't1' },
      { orderId: 2, tableId: 't2' },
      { orderId: 3, tableId: 't3' },
    );
    doActions(s, COUNTER);
    expect(s.server.hands.map((h) => h.kind === 'dish' && h.orderId)).toEqual([1, 2]);
    expect(s.kitchen.ready).toEqual([{ orderId: 3, tableId: 't3' }]);
  });

  it('a dirty stack takes a hand', () => {
    const s = calm();
    table(s, 't1').status = 'dirty';
    s.server.hands.push({ kind: 'dish', orderId: 1, tableId: 't2' });
    s.kitchen.ready.push({ orderId: 2, tableId: 't3' });
    doActions(s, T('t1'), COUNTER);
    expect(s.server.hands).toHaveLength(2);
    expect(s.kitchen.ready).toHaveLength(1);
  });

  it('the tub drops all dirty stacks and keeps plates', () => {
    const s = calm();
    s.server.hands.push(
      { kind: 'dirty', fromTableId: 't1' },
      { kind: 'dish', orderId: 4, tableId: 't2' },
    );
    const evs = doActions(s, TUB);
    expect(ofType(evs, 'dishesDropped')).toEqual([{ type: 'dishesDropped', count: 1 }]);
    expect(s.server.hands).toEqual([{ kind: 'dish', orderId: 4, tableId: 't2' }]);
  });

  it('the counter drops all tickets at once', () => {
    const s = calm();
    s.server.tickets.push({ orderId: 1, tableId: 't1' }, { orderId: 2, tableId: 't2' });
    const evs = doActions(s, COUNTER);
    expect(ofType(evs, 'ordersDropped')).toEqual([{ type: 'ordersDropped', count: 2 }]);
    expect(s.kitchen.cooking.map((c) => c.remainingMs)).toEqual([
      s.balance.cookMs,
      s.balance.cookMs,
    ]);
  });
});

describe('hearts', () => {
  const drainCases: [PartyStatus, boolean][] = [
    ['inLine', true],
    ['reading', false],
    ['readyToOrder', true],
    ['waitingForFood', true],
    ['eating', false],
    ['readyToPay', true],
  ];
  it.each(drainCases)('%s drains: %s', (status, drains) => {
    const s = quietState();
    const p = addParty(s, {
      status,
      tableId: status === 'inLine' ? null : 't3',
      statusTimerMs: 1e9,
    });
    tick(s, 1000);
    const expected = s.balance.maxHearts - s.balance.heartDrainPerSec[status];
    expect(p.hearts).toBeCloseTo(expected, 6);
    expect(p.hearts < s.balance.maxHearts).toBe(drains);
  });

  it('hurried customers drain faster by drainMultiplier', () => {
    const s = quietState();
    const r = addParty(s, { type: 'regular' });
    const h = addParty(s, { type: 'hurried' });
    tick(s, 2000);
    const lostR = s.balance.maxHearts - r.hearts;
    const lostH = s.balance.maxHearts - h.hearts;
    expect(lostH / lostR).toBeCloseTo(s.balance.drainMultiplier.hurried, 6);
  });

  it('taking an order, serving and collecting restore hearts, capped at max', () => {
    const s = calm({ heartsOnService: 1 });
    const p = addParty(s, { tableId: 't1', status: 'readyToOrder', hearts: 2 });
    doActions(s, T('t1'));
    expect(p.hearts).toBe(3);
    s.server.hands.push({ kind: 'dish', orderId: p.orderId!, tableId: 't1' });
    p.hearts = 4.5;
    doActions(s, T('t1'));
    expect(p.hearts).toBe(s.balance.maxHearts);
  });
});

describe('walkouts', () => {
  it('a party in line walks out at 0 hearts', () => {
    const s = quietState();
    const p = addParty(s, { hearts: 0.001 });
    const evs = tick(s, TICK_MS);
    expect(ofType(evs, 'partyWalkedOut')).toEqual([
      { type: 'partyWalkedOut', partyId: p.id, tableId: null },
    ]);
    expect(s.parties).toEqual([]);
    expect(s.stats.walkouts).toBe(1);
  });

  it('before food, the table is freed and the ticket/order is discarded', () => {
    for (const where of ['tickets', 'cooking', 'ready', 'hands'] as const) {
      const s = quietState();
      const p = addParty(s, { tableId: 't1', status: 'waitingForFood', hearts: 0.001 });
      p.orderId = 42;
      if (where === 'tickets') s.server.tickets.push({ orderId: 42, tableId: 't1' });
      if (where === 'cooking')
        s.kitchen.cooking.push({ orderId: 42, tableId: 't1', remainingMs: 1e9 });
      if (where === 'ready') s.kitchen.ready.push({ orderId: 42, tableId: 't1' });
      if (where === 'hands') s.server.hands.push({ kind: 'dish', orderId: 42, tableId: 't1' });
      const evs = tick(s, TICK_MS);
      expect(ofType(evs, 'partyWalkedOut')).toEqual([
        { type: 'partyWalkedOut', partyId: p.id, tableId: 't1' },
      ]);
      expect(table(s, 't1')).toMatchObject({ status: 'free', partyId: null });
      expect(s.server.tickets).toEqual([]);
      expect(s.kitchen.cooking).toEqual([]);
      expect(s.kitchen.ready).toEqual([]);
      expect(s.server.hands).toEqual([]);
    }
  });

  it('a party that was served leaves a dirty table and no tip', () => {
    const s = quietState();
    addParty(s, { tableId: 't2', status: 'readyToPay', hearts: 0.001 });
    tick(s, TICK_MS);
    expect(table(s, 't2')).toMatchObject({ status: 'dirty', partyId: null });
    expect(s.tips).toBe(0);
  });

  it('a party at 0 hearts in readyToOrder walks out before the server arrives', () => {
    const s = quietState();
    addParty(s, { tableId: 't1', status: 'readyToOrder', hearts: 0.05 });
    const evs = doActions(s, T('t1'));
    expect(ofType(evs, 'partyWalkedOut')).toHaveLength(1);
    expect(ofType(evs, 'actionFizzled').map((e) => e.reason)).toEqual(['nothingToDo']);
  });
});

describe('tips', () => {
  it.each([
    [2, 'regular', 5, 6],
    [4, 'regular', 5, 12],
    [3, 'hurried', 5, 14], // 3*3*1.5 = 13.5 -> 14
    [2, 'regular', 2.5, 3],
    [1, 'regular', 0, 0],
  ] as const)('size %i %s at %f hearts tips %i', (size, type, hearts, expected) => {
    const s = calm();
    const p = addParty(s, { size, type, hearts });
    expect(tipFor(s, p)).toBe(expected);
  });

  it('collect computes the tip after restoring hearts', () => {
    const s = calm({ heartsOnService: 1 });
    addParty(s, { tableId: 't3', size: 4, status: 'readyToPay', hearts: 1.5 });
    const [tip] = ofType(doActions(s, T('t3')), 'tipEarned');
    expect(tip!.amount).toBe(Math.round(3 * 4 * (2.5 / 5)));
    expect(s.tips).toBe(tip!.amount);
  });
});

describe('chain', () => {
  it('same-kind successes build a chain and pay chainBonusPerStep*(n-1)', () => {
    const s = calm({ chainMinLength: 2, chainBonusPerStep: 1 });
    for (const id of ['t1', 't2', 't3'])
      addParty(s, { tableId: id, status: 'readyToPay', size: 1 });
    const evs = doActions(s, T('t1'), T('t2'), T('t3'));
    expect(ofType(evs, 'chainIncreased')).toEqual([
      { type: 'chainIncreased', kind: 'collect', count: 2, bonus: 1 },
      { type: 'chainIncreased', kind: 'collect', count: 3, bonus: 2 },
    ]);
    const tips = ofType(evs, 'tipEarned');
    expect(tips.map((t) => t.chainBonus)).toEqual([0, 1, 2]);
    expect(s.tips).toBe(3 * 3 + 0 + 1 + 2);
    expect(s.stats.bestChain).toBe(3);
  });

  it('a different table action resets to 1; a fizzle does not break it', () => {
    const s = calm();
    addParty(s, { tableId: 't1', status: 'readyToOrder' });
    addParty(s, { tableId: 't2', status: 'readyToOrder' });
    doActions(s, T('t1'), T('t3') /* fizzle */, T('t2'));
    expect(s.chain).toEqual({ kind: 'takeOrder', count: 2 });
    table(s, 't4').status = 'dirty';
    doActions(s, T('t4'));
    expect(s.chain).toEqual({ kind: 'clear', count: 1 });
    expect(s.stats.bestChain).toBe(2);
  });

  it('counter and tub trips neither count toward a chain nor break one', () => {
    const s = calm({ chainMinLength: 2, chainBonusPerStep: 1 });
    addParty(s, { tableId: 't1', status: 'readyToOrder' });
    addParty(s, { tableId: 't2', status: 'readyToOrder' });
    doActions(s, T('t1'));
    // Drop the ticket, then pick its dish up later: two successful counter trips.
    const evs = doActions(s, COUNTER);
    runUntil(s, (st) => st.kitchen.ready.length > 0);
    evs.push(...doActions(s, COUNTER));
    expect(s.server.hands).toHaveLength(1);
    expect(ofType(evs, 'chainIncreased')).toEqual([]);
    expect(s.chain).toEqual({ kind: 'takeOrder', count: 1 });
    // A dirty plate to the tub is neutral too.
    table(s, 't3').status = 'dirty';
    doActions(s, T('t3'), TUB);
    expect(s.chain).toEqual({ kind: 'clear', count: 1 });
    // ...so a takeOrder after a clear restarts; but takeOrder, counter, takeOrder chains.
    doActions(s, T('t2'));
    expect(s.chain).toEqual({ kind: 'takeOrder', count: 1 });
    addParty(s, { tableId: 't4', status: 'readyToOrder' });
    const evs2 = doActions(s, COUNTER, T('t4'));
    expect(s.chain).toEqual({ kind: 'takeOrder', count: 2 });
    expect(ofType(evs2, 'chainIncreased')).toEqual([
      { type: 'chainIncreased', kind: 'takeOrder', count: 2, bonus: 1 },
    ]);
  });

  it('respects chainMinLength', () => {
    const s = calm({ chainMinLength: 3, chainBonusPerStep: 2 });
    for (const id of ['t1', 't2', 't3']) addParty(s, { tableId: id, status: 'readyToOrder' });
    const evs = doActions(s, T('t1'), T('t2'), T('t3'));
    expect(ofType(evs, 'chainIncreased')).toEqual([
      { type: 'chainIncreased', kind: 'takeOrder', count: 3, bonus: 4 },
    ]);
    expect(s.tips).toBe(4);
  });
});

describe('spawning', () => {
  it('first party arrives at firstSpawnMs, then the interval lerps start -> end', () => {
    const s = createInitialState({ seed: 3 });
    const b = s.balance;
    expect(spawnIntervalAt(s, 0)).toBe(b.spawnIntervalMs.start);
    expect(spawnIntervalAt(s, b.shiftLengthMs)).toBe(b.spawnIntervalMs.end);
    expect(spawnIntervalAt(s, b.shiftLengthMs / 2)).toBe(
      (b.spawnIntervalMs.start + b.spawnIntervalMs.end) / 2,
    );
    const evs = runUntil(s, (_st, e) => e.some((x) => x.type === 'partyArrived'));
    expect(s.timeMs).toBe(b.firstSpawnMs);
    expect(ofType(evs, 'partyArrived')).toHaveLength(1);
  });

  it('never exceeds maxLineLength, and sizes/types follow the balance', () => {
    const s = createInitialState({
      seed: 11,
      balance: {
        ...DEFAULT_BALANCE,
        heartDrainPerSec: NO_DRAIN,
        spawnIntervalMs: { start: 100, end: 100 },
      },
    });
    const seen: { size: number; type: string }[] = [];
    for (let i = 0; i < 400; i++) {
      for (const e of tick(s, TICK_MS)) {
        if (e.type === 'partyArrived') {
          const p = s.parties.find((x) => x.id === e.partyId)!;
          seen.push({ size: p.size, type: p.type });
        }
      }
      expect(getLine(s).length).toBeLessThanOrEqual(s.balance.maxLineLength);
      // Empty the line now and then so spawning keeps going.
      if (i % 20 === 0) s.parties = [];
    }
    expect(seen.length).toBeGreaterThan(50);
    for (const p of seen) {
      expect(p.size).toBeGreaterThanOrEqual(1);
      expect(p.size).toBeLessThanOrEqual(4);
    }
    expect(new Set(seen.map((p) => p.size))).toEqual(new Set([1, 2, 3, 4]));
    expect(new Set(seen.map((p) => p.type))).toEqual(new Set(['regular', 'hurried']));
  });

  it('a party size with weight 0 never spawns', () => {
    const s = createInitialState({
      seed: 5,
      balance: {
        ...DEFAULT_BALANCE,
        heartDrainPerSec: NO_DRAIN,
        spawnIntervalMs: { start: 50, end: 50 },
        partySizeWeights: [0, 1, 0, 0],
        hurriedChance: 0,
      },
    });
    for (let i = 0; i < 200; i++) {
      tick(s, TICK_MS);
      s.parties.forEach((p) => expect(p).toMatchObject({ size: 2, type: 'regular' }));
      s.parties = [];
    }
  });
});

describe('shift end (soft close)', () => {
  /** Quiet, short shift: 10s on the clock, 5s of overtime at most. */
  const short = (o: Partial<Balance> = {}) =>
    calm({ shiftLengthMs: 10_000, closingMaxMs: 5_000, ...o });

  it('with nobody seated, the door closes and the shift ends at shiftLengthMs', () => {
    const s = createInitialState({ seed: 2 });
    const evs = tick(s, s.balance.shiftLengthMs + 5_000);
    expect(s.timeMs).toBe(s.balance.shiftLengthMs);
    expect(s.phase).toBe('ended');
    const types = evs.map((e) => e.type);
    expect(types.indexOf('doorClosed')).toBeLessThan(types.indexOf('shiftEnded'));
    expect(ofType(evs, 'shiftEnded')).toEqual([
      { type: 'shiftEnded', tips: s.tips, goal: s.balance.tipsGoal, stats: s.stats },
    ]);
    expect(tick(s, 1000)).toEqual([]);
    expect(s.timeMs).toBe(s.balance.shiftLengthMs);
  });

  it('switches to closing exactly at shiftLengthMs and stops spawning', () => {
    const s = createInitialState({
      seed: 4,
      balance: { ...DEFAULT_BALANCE, shiftLengthMs: 10_000, closingMaxMs: 60_000 },
    });
    s.balance = { ...s.balance, heartDrainPerSec: NO_DRAIN };
    const seated = addParty(s, { tableId: 't3', status: 'readyToOrder', size: 1 });
    tick(s, 9_950);
    expect(s.phase).toBe('playing');
    const evs = tick(s, 20_000);
    expect(ofType(evs, 'doorClosed')).toHaveLength(1);
    expect(s.phase).toBe('closing');
    expect(s.timeMs).toBe(29_950);
    // Nothing arrives after the door closes (spawn interval is 16s at most here).
    expect(ofType(evs, 'partyArrived')).toEqual([]);
    expect(s.parties).toEqual([seated]);
  });

  it('sends the line home without counting walkouts', () => {
    const s = short();
    addParty(s);
    addParty(s);
    const seated = addParty(s, { tableId: 't1', status: 'readyToOrder' });
    const evs = tick(s, 10_000);
    expect(ofType(evs, 'doorClosed')).toEqual([{ type: 'doorClosed', partiesSentHome: 2 }]);
    expect(ofType(evs, 'partyWalkedOut')).toEqual([]);
    expect(s.stats.walkouts).toBe(0);
    expect(s.parties).toEqual([seated]);
    expect(getLine(s)).toEqual([]);
    expect(s.phase).toBe('closing');
  });

  it('seated parties finish and pay during closing, and the shift ends once they leave', () => {
    const s = short({ closingMaxMs: 60_000 });
    const p = addParty(s, { tableId: 't1', status: 'readyToOrder', size: 2 });
    tick(s, 10_000);
    expect(s.phase).toBe('closing');
    // Commands still work while closing.
    doActions(s, T('t1'), COUNTER);
    runUntil(s, (st) => st.kitchen.ready.length > 0);
    doActions(s, COUNTER, T('t1'));
    expect(p.status).toBe('eating');
    runUntil(s, () => p.status === 'readyToPay');
    expect(s.phase).toBe('closing');
    const evs = doActions(s, T('t1'));
    expect(ofType(evs, 'tipEarned')).toHaveLength(1);
    expect(s.stats.partiesServed).toBe(1);
    expect(s.phase).toBe('ended');
    expect(ofType(evs, 'shiftEnded')).toEqual([
      { type: 'shiftEnded', tips: s.tips, goal: s.balance.tipsGoal, stats: s.stats },
    ]);
    expect(s.tips).toBeGreaterThan(0);
  });

  it('seated parties can still walk out while closing', () => {
    // 5 hearts at 0.25/s: they leave 20s in, 10s after the door closes.
    const s = short({
      closingMaxMs: 60_000,
      heartDrainPerSec: { ...NO_DRAIN, readyToOrder: 0.25 },
    });
    addParty(s, { tableId: 't1', status: 'readyToOrder', hearts: 5 });
    const evs = tick(s, 60_000);
    expect(ofType(evs, 'doorClosed')).toHaveLength(1);
    expect(ofType(evs, 'partyWalkedOut')).toHaveLength(1);
    expect(s.stats.walkouts).toBe(1);
    expect(s.phase).toBe('ended');
    expect(s.timeMs).toBe(20_000);
  });

  it('ends at the overtime cap even with guests still seated', () => {
    const s = short();
    addParty(s, { tableId: 't1', status: 'readyToOrder' });
    const evs = tick(s, 60_000);
    expect(s.timeMs).toBe(15_000);
    expect(s.phase).toBe('ended');
    expect(ofType(evs, 'shiftEnded')).toHaveLength(1);
    expect(s.stats.walkouts).toBe(0);
    expect(tick(s, 1000)).toEqual([]);
  });

  it('emits doorClosed and shiftEnded exactly once across many small ticks', () => {
    const s = short();
    addParty(s);
    addParty(s, { tableId: 't1', status: 'readyToOrder' });
    const evs = [];
    for (let i = 0; i < 1000; i++) evs.push(...tick(s, 37));
    expect(ofType(evs, 'doorClosed')).toHaveLength(1);
    expect(ofType(evs, 'shiftEnded')).toHaveLength(1);
    expect(s.timeMs).toBe(15_000);
  });

  it('commands are accepted while closing and rejected once ended', () => {
    const s = short();
    addParty(s, { tableId: 't1', status: 'readyToOrder' });
    tick(s, 10_000);
    expect(s.phase).toBe('closing');
    expect(applyCommand(s, { type: 'interact', target: T('t1') })).toEqual([]);
    tick(s, 10_000);
    expect(s.phase).toBe('ended');
    expect(applyCommand(s, { type: 'interact', target: T('t1') })).toMatchObject([
      { type: 'commandRejected', reason: 'shiftEnded' },
    ]);
  });
});
