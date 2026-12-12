import { describe, expect, it } from 'vitest';
import { canSeat, hitTest, mapTap } from '../../src/input/hitTest';
import { createInitialState } from '../../src/sim';
import { buildFixture } from '../../src/view/fixture';
import { HUD_BUTTONS } from '../../src/view/geometry';

// Fixture 1: parties 1 (size 2), 2 (size 3), 6 (size 1) in line slots 0..2;
// t1/t2/t4 occupied, t3 (capacity 4) dirty.
const fx = () => buildFixture(1);

describe('hitTest', () => {
  it('finds tables, counter, tub and HUD buttons at their layout positions', () => {
    const s = createInitialState({ seed: 1 });
    for (const t of s.layout.tables) {
      expect(hitTest(s, t.pos.x, t.pos.y)).toEqual({ kind: 'table', tableId: t.id });
    }
    expect(hitTest(s, s.layout.counter.pos.x, s.layout.counter.pos.y)).toEqual({ kind: 'counter' });
    expect(hitTest(s, s.layout.tub.pos.x, s.layout.tub.pos.y)).toEqual({ kind: 'tub' });
    expect(hitTest(s, HUD_BUTTONS.clearQueue.x, HUD_BUTTONS.clearQueue.y)).toEqual({
      kind: 'button',
      id: 'clearQueue',
    });
    expect(hitTest(s, HUD_BUTTONS.pause.x, HUD_BUTTONS.pause.y)).toEqual({
      kind: 'button',
      id: 'pause',
    });
  });

  it('finds parties by line slot, front of the line first', () => {
    const s = fx();
    const [a, b, c] = s.layout.lineSlots;
    expect(hitTest(s, a!.x, a!.y)).toEqual({ kind: 'party', partyId: 1 });
    expect(hitTest(s, b!.x + 50, b!.y - 40)).toEqual({ kind: 'party', partyId: 2 });
    expect(hitTest(s, c!.x, c!.y)).toEqual({ kind: 'party', partyId: 6 });
  });

  it('returns null for empty slots and empty floor', () => {
    const s = fx();
    const last = s.layout.lineSlots[3]!;
    expect(hitTest(s, last.x, last.y)).toBeNull();
    expect(hitTest(s, 540, 360)).toBeNull();
  });

  it('gives every target a tap area of at least 48px each way', () => {
    const s = fx();
    for (const t of s.layout.tables) {
      for (const [dx, dy] of [
        [-24, -24],
        [24, 24],
      ]) {
        expect(hitTest(s, t.pos.x + dx!, t.pos.y + dy!)?.kind).toBe('table');
      }
    }
    const slot = s.layout.lineSlots[0]!;
    expect(hitTest(s, slot.x - 24, slot.y - 24)?.kind).toBe('party');
    expect(hitTest(s, slot.x + 24, slot.y + 24)?.kind).toBe('party');
  });
});

describe('mapTap', () => {
  it('sends interact for tables, counter and tub when nothing is selected', () => {
    const s = fx();
    expect(mapTap(s, null, { kind: 'table', tableId: 't2' }).commands).toEqual([
      { type: 'interact', target: { kind: 'table', tableId: 't2' } },
    ]);
    expect(mapTap(s, null, { kind: 'counter' }).commands).toEqual([
      { type: 'interact', target: { kind: 'counter' } },
    ]);
    expect(mapTap(s, null, { kind: 'tub' }).commands).toEqual([
      { type: 'interact', target: { kind: 'tub' } },
    ]);
    expect(mapTap(s, null, null)).toEqual({ commands: [], selection: null, ui: [] });
  });

  it('tapping a free table with no selection seats the first waiting party that fits', () => {
    const s = fx(); // line: 1 (size 2), 2 (size 3), 6 (size 1)
    const t3 = s.tables.find((t) => t.id === 't3')!;
    t3.status = 'free';
    expect(mapTap(s, null, { kind: 'table', tableId: 't3' })).toEqual({
      commands: [{ type: 'seat', partyId: 1, tableId: 't3' }],
      selection: null,
      ui: [],
    });
    // With the front party gone, a 2-seat table skips party 2 (size 3) for party 6 (size 1).
    const t1 = s.tables.find((t) => t.id === 't1')!;
    t1.status = 'free';
    t1.partyId = null;
    s.parties.find((p) => p.id === 1)!.status = 'reading';
    expect(mapTap(s, null, { kind: 'table', tableId: 't1' }).commands).toEqual([
      { type: 'seat', partyId: 6, tableId: 't1' },
    ]);
  });

  it('tapping a free table when nobody fits tries the front party (sim gives feedback)', () => {
    const s = fx();
    for (const p of s.parties) if (p.status === 'inLine') p.size = 4;
    const t1 = s.tables.find((t) => t.id === 't1')!;
    t1.status = 'free';
    t1.partyId = null;
    expect(mapTap(s, null, { kind: 'table', tableId: 't1' }).commands).toEqual([
      { type: 'seat', partyId: 1, tableId: 't1' },
    ]);
  });

  it('tapping a free table with nobody waiting does nothing (no pointless walk)', () => {
    const s = createInitialState({ seed: 1 });
    expect(mapTap(s, null, { kind: 'table', tableId: 't1' })).toEqual({
      commands: [],
      selection: null,
      ui: [],
    });
  });

  it('selects a party in line, and tapping it again deselects', () => {
    const s = fx();
    const r = mapTap(s, null, { kind: 'party', partyId: 2 });
    expect(r).toEqual({ commands: [], selection: 2, ui: [] });
    expect(mapTap(s, 2, { kind: 'party', partyId: 2 }).selection).toBeNull();
    expect(mapTap(s, 2, { kind: 'party', partyId: 1 }).selection).toBe(1);
  });

  it('seats the selected party at a free table that fits and clears the selection', () => {
    const s = fx();
    const t3 = s.tables.find((t) => t.id === 't3')!;
    t3.status = 'free';
    expect(canSeat(s, 2, 't3')).toBe(true);
    expect(mapTap(s, 2, { kind: 'table', tableId: 't3' })).toEqual({
      commands: [{ type: 'seat', partyId: 2, tableId: 't3' }],
      selection: null,
      ui: [],
    });
  });

  it('still sends seat for a table that does not fit (sim rejects) but keeps the selection', () => {
    const s = fx();
    // t3 is dirty in the fixture.
    expect(mapTap(s, 2, { kind: 'table', tableId: 't3' })).toEqual({
      commands: [{ type: 'seat', partyId: 2, tableId: 't3' }],
      selection: 2,
      ui: [],
    });
    // Too small: party 2 has 3 people, t1 seats 2.
    s.tables.find((t) => t.id === 't1')!.status = 'free';
    expect(canSeat(s, 2, 't1')).toBe(false);
  });

  it('cancels the selection when tapping the counter, tub or empty floor', () => {
    const s = fx();
    for (const hit of [{ kind: 'counter' } as const, { kind: 'tub' } as const, null]) {
      expect(mapTap(s, 1, hit)).toEqual({ commands: [], selection: null, ui: [] });
    }
  });

  it('drops a stale selection for a party no longer in line', () => {
    const s = fx();
    // Party 3 is seated at t1, so it cannot be a selection: the tap is a plain interact.
    expect(mapTap(s, 3, { kind: 'table', tableId: 't2' }).commands).toEqual([
      { type: 'interact', target: { kind: 'table', tableId: 't2' } },
    ]);
  });

  it('maps HUD buttons and keeps the selection', () => {
    const s = fx();
    expect(mapTap(s, 1, { kind: 'button', id: 'clearQueue' })).toEqual({
      commands: [{ type: 'clearQueue' }],
      selection: 1,
      ui: [],
    });
    expect(mapTap(s, null, { kind: 'button', id: 'pause' })).toEqual({
      commands: [],
      selection: null,
      ui: ['togglePause'],
    });
  });
});

describe('help and hints buttons', () => {
  it('hit-test and map to UI actions, keeping the selection', () => {
    const s = buildFixture(1);
    expect(hitTest(s, HUD_BUTTONS.help.x, HUD_BUTTONS.help.y)).toEqual({
      kind: 'button',
      id: 'help',
    });
    expect(hitTest(s, HUD_BUTTONS.hints.x, HUD_BUTTONS.hints.y)).toEqual({
      kind: 'button',
      id: 'hints',
    });
    expect(mapTap(s, 1, { kind: 'button', id: 'help' })).toEqual({
      commands: [],
      selection: 1,
      ui: ['openHelp'],
    });
    expect(mapTap(s, null, { kind: 'button', id: 'hints' })).toEqual({
      commands: [],
      selection: null,
      ui: ['toggleHints'],
    });
  });

  it('do not overlap each other or the counter', () => {
    const s = buildFixture(1);
    const ids = Object.keys(HUD_BUTTONS) as (keyof typeof HUD_BUTTONS)[];
    for (const a of ids) {
      for (const b of ids) {
        if (a >= b) continue;
        const A = HUD_BUTTONS[a];
        const B = HUD_BUTTONS[b];
        const overlap =
          Math.abs(A.x - B.x) < (A.w + B.w) / 2 && Math.abs(A.y - B.y) < (A.h + B.h) / 2;
        expect(overlap, `${a} vs ${b}`).toBe(false);
      }
      const r = HUD_BUTTONS[a];
      expect(r.w).toBeGreaterThanOrEqual(48);
      expect(r.h).toBeGreaterThanOrEqual(48);
    }
    // The kitchen's top edge stays tappable below the buttons.
    expect(hitTest(s, s.layout.counter.pos.x, s.layout.counter.pos.y - 60)).toEqual({
      kind: 'counter',
    });
  });
});
