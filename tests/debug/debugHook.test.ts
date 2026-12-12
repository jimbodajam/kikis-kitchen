import { describe, expect, it, vi } from 'vitest';
import {
  installDebugHook,
  isDebugEnabled,
  makeSnapshot,
  pushEvents,
  type DebugHookApi,
  type KikiDebug,
} from '../../src/debug';
import { createInitialState, type GameEvent, type GameState } from '../../src/sim';

function populatedState(): GameState {
  const s = createInitialState({ seed: 1 });
  s.timeMs = 1234;
  s.tips = 7;
  s.parties.push({
    id: 1,
    type: 'regular',
    size: 2,
    status: 'waitingForFood',
    hearts: 3.5,
    statusTimerMs: 0,
    tableId: 't1',
    orderId: 4,
    arrivedAtMs: 100,
  });
  const t1 = s.tables[0]!;
  t1.status = 'occupied';
  t1.partyId = 1;
  s.server.hands.push({ kind: 'dish', orderId: 4, tableId: t1.id });
  s.server.queue.push({ kind: 'counter' }, { kind: 'tub' });
  s.server.tickets.push({ orderId: 9, tableId: 't2' });
  s.kitchen.cooking.push({ orderId: 5, tableId: 't2', remainingMs: 100 });
  s.kitchen.ready.push({ orderId: 6, tableId: 't3' });
  return s;
}

const arrived = (partyId: number): GameEvent => ({ type: 'partyArrived', partyId });

describe('makeSnapshot', () => {
  it('summarises the state', () => {
    const s = populatedState();
    const snap = makeSnapshot(s);
    expect(snap.timeMs).toBe(1234);
    expect(snap.phase).toBe('playing');
    expect(snap.tips).toBe(7);
    expect(snap.parties).toEqual([
      {
        id: 1,
        type: 'regular',
        size: 2,
        status: 'waitingForFood',
        hearts: 3.5,
        tableId: 't1',
        orderId: 4,
      },
    ]);
    expect(snap.tables).toHaveLength(s.tables.length);
    expect(snap.tables[0]).toEqual({
      id: s.tables[0]!.id,
      capacity: s.tables[0]!.capacity,
      status: 'occupied',
      partyId: 1,
    });
    expect(snap.server).toEqual({
      pos: s.server.pos,
      hands: [{ kind: 'dish', orderId: 4, tableId: s.tables[0]!.id }],
      tickets: 1,
      queueLength: 2,
      busy: false,
    });
    expect(snap.kitchen).toEqual({ cooking: 1, ready: 1, readyOrderIds: [6] });
  });

  it('is JSON-safe and detached from the live state', () => {
    const s = populatedState();
    const snap = makeSnapshot(s);
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
    expect(snap).not.toHaveProperty('rng');
    s.server.pos.x += 50;
    s.server.hands.length = 0;
    expect(snap.server.pos.x).not.toBe(s.server.pos.x);
    expect(snap.server.hands).toHaveLength(1);
  });
});

describe('pushEvents', () => {
  it('appends in order', () => {
    const log: GameEvent[] = [];
    pushEvents(log, [arrived(1), arrived(2)], 5);
    pushEvents(log, [arrived(3)], 5);
    expect(log.map((e) => (e as { partyId: number }).partyId)).toEqual([1, 2, 3]);
  });

  it('drops the oldest past the limit and keeps the same array', () => {
    const log: GameEvent[] = [];
    const ref = log;
    for (let i = 1; i <= 7; i++) pushEvents(log, [arrived(i)], 5);
    expect(log).toBe(ref);
    expect(log.map((e) => (e as { partyId: number }).partyId)).toEqual([3, 4, 5, 6, 7]);
    pushEvents(
      log,
      Array.from({ length: 12 }, (_, i) => arrived(100 + i)),
      5,
    );
    expect(log.map((e) => (e as { partyId: number }).partyId)).toEqual([107, 108, 109, 110, 111]);
  });
});

describe('isDebugEnabled', () => {
  it('is forced off by ?debug=0, even in dev', () => {
    expect(isDebugEnabled(true, '?debug=0')).toBe(false);
    expect(isDebugEnabled(false, '?seed=3&debug=0')).toBe(false);
  });

  it('is on in dev or with ?debug=1', () => {
    expect(isDebugEnabled(true, '')).toBe(true);
    expect(isDebugEnabled(false, '')).toBe(false);
    expect(isDebugEnabled(false, '?seed=3&debug=1')).toBe(true);
    expect(isDebugEnabled(false, '?debug=0')).toBe(false);
  });
});

describe('installDebugHook', () => {
  function setup(enabled = true) {
    const state = populatedState();
    const api: DebugHookApi = {
      getState: () => state,
      issue: vi.fn(() => [arrived(10)]),
      advance: vi.fn(() => [arrived(20), arrived(21)]),
      setTimeScale: vi.fn(),
    };
    const target: { __kiki?: KikiDebug } = {};
    const handle = installDebugHook(api, { enabled, target, eventLogLimit: 4 });
    return { state, api, target, handle };
  }

  it('installs nothing when disabled', () => {
    const { target, handle } = setup(false);
    expect(handle).toBeNull();
    expect(target.__kiki).toBeUndefined();
  });

  it('delegates to the api and logs events', () => {
    const { state, api, target, handle } = setup();
    const kiki = target.__kiki!;
    expect(kiki.getState()).toBe(state);
    expect(kiki.snapshot().tips).toBe(7);

    const cmd = { type: 'clearQueue' } as const;
    expect(kiki.issue(cmd)).toEqual([arrived(10)]);
    expect(api.issue).toHaveBeenCalledWith(cmd);
    kiki.advance(500);
    expect(api.advance).toHaveBeenCalledWith(500);
    handle!.recordEvents([arrived(30), arrived(31)]);
    // Limit 4: the oldest (10) was trimmed.
    expect(kiki.events.map((e) => (e as { partyId: number }).partyId)).toEqual([20, 21, 30, 31]);

    kiki.setTimeScale(0);
    expect(api.setTimeScale).toHaveBeenCalledWith(0);
    expect(() => kiki.setTimeScale(-1)).toThrow();
    expect(() => kiki.advance(Number.NaN)).toThrow();
  });

  it('uninstall removes __kiki', () => {
    const { target, handle } = setup();
    handle!.uninstall();
    expect(target.__kiki).toBeUndefined();
  });
});
