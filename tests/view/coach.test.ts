import { describe, expect, it } from 'vitest';
import { applyCommand, type GameState, type Target } from '../../src/sim';
import {
  actionableTargets,
  nextHint,
  shouldShowHint,
  tableNumber,
  type Hint,
} from '../../src/view/coach';
import { buildFixture } from '../../src/view/fixture';
import { Prefs, type KeyValueStore } from '../../src/view/prefs';
import { addParty, quietState, table } from '../sim/fixtures';

const T = (tableId: string): Target => ({ kind: 'table', tableId });

/** Compact view of actionableTargets: 'table:t1=order', 'counter=drop+pickup'. */
function summary(state: GameState): string[] {
  return actionableTargets(state).map(
    (a) =>
      `${a.target.kind === 'table' ? `table:${a.target.tableId}` : a.target.kind}=${a.reasons.join('+')}`,
  );
}

function waitingForFood(state: GameState, tableId: string, orderId: number, hearts = 5) {
  const p = addParty(state, { tableId, status: 'waitingForFood', hearts });
  p.orderId = orderId;
  return p;
}

describe('actionableTargets', () => {
  it('is empty in a quiet, empty restaurant', () => {
    expect(summary(quietState())).toEqual([]);
  });

  it('glows free tables a waiting party fits, not ones that are too small', () => {
    const s = quietState();
    addParty(s, { size: 3 });
    expect(summary(s)).toEqual(['table:t3=seat', 'table:t4=seat']);
    addParty(s, { size: 2 });
    expect(summary(s)).toEqual([
      'table:t1=seat',
      'table:t2=seat',
      'table:t3=seat',
      'table:t4=seat',
    ]);
  });

  it('marks tables ready to order and ready to pay', () => {
    const s = quietState();
    addParty(s, { tableId: 't1', status: 'readyToOrder' });
    addParty(s, { tableId: 't2', status: 'readyToPay' });
    expect(summary(s)).toEqual(['table:t1=order', 'table:t2=pay']);
  });

  it('ignores parties reading or eating (a tap would fizzle)', () => {
    const s = quietState();
    addParty(s, { tableId: 't1', status: 'reading' });
    addParty(s, { tableId: 't2', status: 'eating' });
    expect(summary(s)).toEqual([]);
  });

  it('marks a waiting table only when its own dish is in hand', () => {
    const s = quietState();
    waitingForFood(s, 't3', 7);
    expect(summary(s)).toEqual([]);
    s.server.hands.push({ kind: 'dish', orderId: 99, tableId: 't4' });
    expect(summary(s)).toEqual([]);
    s.server.hands.push({ kind: 'dish', orderId: 7, tableId: 't3' });
    expect(summary(s)).toEqual(['table:t3=serve']);
  });

  it('marks dirty tables only with a free hand', () => {
    const s = quietState();
    table(s, 't2').status = 'dirty';
    expect(summary(s)).toEqual(['table:t2=clear']);
    s.server.hands = [
      { kind: 'dish', orderId: 1, tableId: 't1' },
      { kind: 'dish', orderId: 2, tableId: 't1' },
    ];
    expect(summary(s)).toEqual([]);
  });

  it('marks the kitchen to drop tickets (hands do not matter) and to pick up (needs a hand)', () => {
    const s = quietState();
    s.server.tickets = [{ orderId: 1, tableId: 't1' }];
    expect(summary(s)).toEqual(['counter=drop']);
    s.kitchen.ready = [{ orderId: 2, tableId: 't2' }];
    expect(summary(s)).toEqual(['counter=drop+pickup']);
    s.server.hands = [
      { kind: 'dirty', fromTableId: 't1' },
      { kind: 'dirty', fromTableId: 't2' },
    ];
    expect(summary(s)).toEqual(['counter=drop', 'tub=tub']);
    s.server.tickets = [];
    expect(summary(s)).toEqual(['tub=tub']);
  });

  it('skips targets the server is already heading to', () => {
    const s = quietState();
    addParty(s, { tableId: 't1', status: 'readyToOrder' });
    addParty(s, { tableId: 't2', status: 'readyToPay' });
    s.server.hands = [{ kind: 'dirty', fromTableId: 't3' }];
    expect(summary(s)).toEqual(['table:t1=order', 'table:t2=pay', 'tub=tub']);
    applyCommand(s, { type: 'interact', target: T('t1') });
    expect(summary(s)).toEqual(['table:t2=pay', 'tub=tub']);
    s.server.current = { target: { kind: 'tub' }, phase: 'walking', remainingMs: 0 };
    expect(summary(s)).toEqual(['table:t2=pay']);
    applyCommand(s, { type: 'clearQueue' });
    expect(summary(s)).toEqual(['table:t1=order', 'table:t2=pay']);
  });

  it('is empty once the shift has ended, but keeps working while closing', () => {
    const s = quietState();
    addParty(s, { tableId: 't1', status: 'readyToPay' });
    s.phase = 'closing';
    expect(summary(s)).toEqual(['table:t1=pay']);
    s.phase = 'ended';
    expect(summary(s)).toEqual([]);
  });

  it('matches the hand-made fixtures', () => {
    // Fixture 1: t2 ready to order, t4 waiting (dish 3 in hand is for t4 but order 4),
    // t3 dirty with full hands, tickets in the pocket, counter current, t3/t4/tub queued.
    expect(summary(buildFixture(1))).toEqual(['table:t2=order']);
    // Fixture 2: t2 ready to pay (queued), t3 dirty, one dirty stack in hand, tub current.
    expect(summary(buildFixture(2))).toEqual(['table:t3=clear']);
  });
});

describe('nextHint', () => {
  const text = (s: GameState, sel: number | null = null) => nextHint(s, sel)?.text ?? null;

  it('says where guests come from in an empty room', () => {
    expect(nextHint(quietState())).toEqual({
      text: 'Guests will come in through the door soon',
      kind: 'wait',
      key: 'empty',
    });
  });

  it('tells you to seat waiting guests', () => {
    const s = quietState();
    addParty(s, { size: 2 });
    expect(nextHint(s)).toEqual({
      text: 'Guests are waiting! Tap a table to seat them',
      kind: 'do',
      key: 'seat',
    });
  });

  it('follows a selected party: tap a glowing table, or explains that none fits', () => {
    const s = quietState();
    const p = addParty(s, { size: 4 });
    expect(text(s, p.id)).toBe('Now tap a glowing table to seat them');
    table(s, 't3').status = 'dirty';
    table(s, 't4').status = 'dirty';
    expect(text(s, p.id)).toBe('No free table fits 4 yet. Tap them again to cancel');
    // A stale selection (no longer in line) is ignored.
    p.status = 'reading';
    expect(text(s, p.id)).not.toContain('glowing');
  });

  it('names the table that is ready to order or pay', () => {
    const s = quietState();
    addParty(s, { tableId: 't2', status: 'readyToOrder' });
    expect(nextHint(s)).toEqual({
      text: 'Table 2 is ready to order. Tap it',
      kind: 'do',
      key: 'order:t2',
    });
    addParty(s, { tableId: 't1', status: 'readyToPay' });
    expect(text(s)).toBe('Table 1 wants to pay. Tap it');
  });

  it('prefers the unhappiest table among equals', () => {
    const s = quietState();
    addParty(s, { tableId: 't1', status: 'readyToOrder', hearts: 4 });
    addParty(s, { tableId: 't4', status: 'readyToOrder', hearts: 1.5 });
    expect(text(s)).toBe('Table 4 is ready to order. Tap it');
  });

  it('walks through the kitchen steps', () => {
    const s = quietState();
    waitingForFood(s, 't3', 5);
    s.server.tickets = [{ orderId: 5, tableId: 't3' }];
    expect(text(s)).toBe('Take the order to the kitchen. Tap it');
    s.server.tickets.push({ orderId: 6, tableId: 't1' });
    expect(text(s)).toBe('Take 2 orders to the kitchen. Tap it');
    s.server.tickets = [];
    s.kitchen.cooking = [{ orderId: 5, tableId: 't3', remainingMs: 1000 }];
    expect(nextHint(s)).toMatchObject({ text: 'The kitchen is cooking…', kind: 'wait' });
    s.kitchen.cooking = [];
    s.kitchen.ready = [{ orderId: 5, tableId: 't3' }];
    expect(text(s)).toBe("Food's ready! Tap the kitchen to pick it up");
    s.kitchen.ready = [];
    s.server.hands = [{ kind: 'dish', orderId: 5, tableId: 't3' }];
    expect(text(s)).toBe('Take the food to table 3');
  });

  it('puts serving food in hand first', () => {
    const s = quietState();
    addParty(s, { tableId: 't1', status: 'readyToPay', hearts: 0.5 });
    waitingForFood(s, 't4', 3);
    s.server.hands = [{ kind: 'dish', orderId: 3, tableId: 't4' }];
    expect(text(s)).toBe('Take the food to table 4');
  });

  it('asks you to clear dirty tables, then empty the dishes in the tub', () => {
    const s = quietState();
    table(s, 't1').status = 'dirty';
    expect(nextHint(s)).toEqual({
      text: 'Table 1 is dirty. Tap it to clear the dishes',
      kind: 'do',
      key: 'clear:t1',
    });
    s.server.hands = [{ kind: 'dirty', fromTableId: 't2' }];
    // A free hand left: clearing comes before the tub.
    expect(text(s)).toBe('Table 1 is dirty. Tap it to clear the dishes');
    s.server.hands.push({ kind: 'dirty', fromTableId: 't3' });
    expect(text(s)).toBe('Drop the dirty dishes in the tub');
  });

  it('with full hands, unloading dishes beats everything except serving', () => {
    const s = quietState();
    addParty(s, { tableId: 't1', status: 'readyToOrder' });
    s.server.hands = [
      { kind: 'dirty', fromTableId: 't2' },
      { kind: 'dirty', fromTableId: 't3' },
    ];
    expect(text(s)).toBe('Drop the dirty dishes in the tub');
  });

  it('reassures while the server is busy or guests are reading or eating', () => {
    const s = quietState();
    addParty(s, { tableId: 't1', status: 'reading' });
    expect(nextHint(s)).toMatchObject({ text: 'Guests are reading the menu…', kind: 'wait' });
    s.parties[0]!.status = 'eating';
    expect(nextHint(s)).toMatchObject({ text: 'Guests are enjoying their food…', kind: 'wait' });
    s.server.current = { target: T('t1'), phase: 'walking', remainingMs: 0 };
    expect(nextHint(s)).toMatchObject({ kind: 'wait', key: 'busy' });
  });

  it('explains a line that no table fits', () => {
    const s = quietState();
    addParty(s, { size: 4 });
    addParty(s, { tableId: 't3', status: 'eating' });
    addParty(s, { tableId: 't4', status: 'eating' });
    expect(nextHint(s)).toMatchObject({ kind: 'wait', key: 'line' });
  });

  it('has a closing message and nothing once the shift ended', () => {
    const s = quietState();
    s.phase = 'closing';
    expect(nextHint(s)).toMatchObject({ kind: 'wait', key: 'closing' });
    s.phase = 'ended';
    expect(nextHint(s)).toBeNull();
  });

  it('matches the fixtures', () => {
    expect(text(buildFixture(1))).toBe('Table 2 is ready to order. Tap it');
    expect(text(buildFixture(2))).toBe('Table 3 is dirty. Tap it to clear the dishes');
  });

  it('keeps hints short enough for the bar', () => {
    const states = [buildFixture(1), buildFixture(2), quietState()];
    const s = quietState();
    addParty(s, { size: 2 });
    addParty(s, { size: 3 });
    states.push(s);
    for (const st of states) expect((nextHint(st)?.text ?? '').length).toBeLessThanOrEqual(56);
  });
});

describe('shouldShowHint', () => {
  const doHint: Hint = { text: 'x', kind: 'do', key: 'x' };
  const waitHint: Hint = { text: 'y', kind: 'wait', key: 'y' };

  it('always shows during the first shift, never with hints off', () => {
    for (const hint of [doHint, waitHint]) {
      expect(shouldShowHint({ hint, hintsOn: true, firstShift: true, idleMs: 0 })).toBe(true);
      expect(shouldShowHint({ hint, hintsOn: false, firstShift: true, idleMs: 1e6 })).toBe(false);
    }
    expect(shouldShowHint({ hint: null, hintsOn: true, firstShift: true, idleMs: 0 })).toBe(false);
  });

  it('after the first shift, shows only "do" hints once the player looks stuck', () => {
    const base = { hintsOn: true, firstShift: false };
    expect(shouldShowHint({ ...base, hint: doHint, idleMs: 5999 })).toBe(false);
    expect(shouldShowHint({ ...base, hint: doHint, idleMs: 6000 })).toBe(true);
    expect(shouldShowHint({ ...base, hint: waitHint, idleMs: 60_000 })).toBe(false);
  });
});

describe('tableNumber', () => {
  it('strips the t prefix', () => {
    expect(tableNumber('t3')).toBe('3');
  });
});

describe('Prefs', () => {
  const memory = (): KeyValueStore & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
    };
  };

  it('remembers the first shift and the hints toggle', () => {
    const store = memory();
    const p = new Prefs(store);
    expect(p.firstShift).toBe(true);
    expect(p.hintsOn).toBe(true);
    p.markFirstShiftDone();
    p.hintsOn = false;
    const again = new Prefs(store);
    expect(again.firstShift).toBe(false);
    expect(again.hintsOn).toBe(false);
  });

  it('falls back to defaults without storage or when storage throws', () => {
    const none = new Prefs(null);
    expect(none.firstShift).toBe(true);
    none.markFirstShiftDone();
    expect(none.hintsOn).toBe(true);
    const broken = new Prefs({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(broken.firstShift).toBe(true);
    expect(() => broken.markFirstShiftDone()).not.toThrow();
    // Node has no localStorage: the default constructor must not throw.
    expect(new Prefs().hintsOn).toBe(true);
  });
});

describe('closing fixture', () => {
  it('still points at the tables to finish', () => {
    const s = buildFixture(3);
    expect(s.phase).toBe('closing');
    expect(summary(s)).toEqual(['table:t1=pay', 'table:t3=clear', 'counter=pickup']);
    expect(nextHint(s)?.text).toBe('Table 1 wants to pay. Tap it');
  });
});
