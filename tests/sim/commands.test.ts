import { describe, expect, it } from 'vitest';
import { applyCommand, type Command } from '../../src/sim';
import { addParty, COUNTER, quietState, T, table, TUB } from './fixtures';

describe('seat', () => {
  it('seats a party in line at a free table that fits', () => {
    const s = quietState();
    const p = addParty(s, { size: 2 });
    const evs = applyCommand(s, { type: 'seat', partyId: p.id, tableId: 't1' });
    expect(evs).toEqual([{ type: 'partySeated', partyId: p.id, tableId: 't1' }]);
    expect(p.status).toBe('reading');
    expect(p.tableId).toBe('t1');
    const [min, max] = s.balance.readingMs;
    expect(p.statusTimerMs).toBeGreaterThanOrEqual(min);
    expect(p.statusTimerMs).toBeLessThanOrEqual(max);
    expect(table(s, 't1')).toMatchObject({ status: 'occupied', partyId: p.id });
  });

  it('allows a small party at a big table', () => {
    const s = quietState();
    const p = addParty(s, { size: 1 });
    expect(applyCommand(s, { type: 'seat', partyId: p.id, tableId: 't4' })[0]?.type).toBe(
      'partySeated',
    );
  });

  const reject = (
    cmd: Command,
    reason: string,
    setup?: (s: ReturnType<typeof quietState>) => void,
  ) => {
    const s = quietState();
    setup?.(s);
    const before = JSON.stringify({ parties: s.parties, tables: s.tables, server: s.server });
    expect(applyCommand(s, cmd)).toEqual([{ type: 'commandRejected', command: cmd, reason }]);
    expect(JSON.stringify({ parties: s.parties, tables: s.tables, server: s.server })).toBe(before);
  };

  it('rejects an unknown party', () => {
    reject({ type: 'seat', partyId: 999_999, tableId: 't1' }, 'unknownParty');
  });

  it('rejects a party that is not in line', () => {
    const s = quietState();
    const p = addParty(s, { tableId: 't1', status: 'reading' });
    const cmd: Command = { type: 'seat', partyId: p.id, tableId: 't2' };
    expect(applyCommand(s, cmd)).toEqual([
      { type: 'commandRejected', command: cmd, reason: 'partyNotInLine' },
    ]);
  });

  it('rejects an unknown table', () => {
    const s = quietState();
    const p = addParty(s);
    const cmd: Command = { type: 'seat', partyId: p.id, tableId: 'nope' };
    expect(applyCommand(s, cmd)[0]).toMatchObject({ reason: 'unknownTable' });
    expect(p.status).toBe('inLine');
  });

  it('rejects an occupied or dirty table', () => {
    const s = quietState();
    addParty(s, { tableId: 't1' });
    table(s, 't2').status = 'dirty';
    const p = addParty(s, { size: 1 });
    for (const tableId of ['t1', 't2']) {
      expect(applyCommand(s, { type: 'seat', partyId: p.id, tableId })[0]).toMatchObject({
        reason: 'tableNotFree',
      });
    }
    expect(p.status).toBe('inLine');
  });

  it('rejects a table that is too small', () => {
    const s = quietState();
    const p = addParty(s, { size: 3 });
    expect(applyCommand(s, { type: 'seat', partyId: p.id, tableId: 't1' })[0]).toMatchObject({
      reason: 'tableTooSmall',
    });
    expect(table(s, 't1').status).toBe('free');
  });
});

describe('interact and clearQueue', () => {
  it('appends targets to the queue in order', () => {
    const s = quietState();
    for (const target of [T('t1'), COUNTER, TUB]) {
      expect(applyCommand(s, { type: 'interact', target })).toEqual([]);
    }
    expect(s.server.queue).toEqual([T('t1'), COUNTER, TUB]);
  });

  it('caps the queue at maxQueue', () => {
    const s = quietState();
    for (let i = 0; i < s.balance.maxQueue; i++) {
      applyCommand(s, { type: 'interact', target: COUNTER });
    }
    const cmd: Command = { type: 'interact', target: TUB };
    expect(applyCommand(s, cmd)).toEqual([
      { type: 'commandRejected', command: cmd, reason: 'queueFull' },
    ]);
    expect(s.server.queue).toHaveLength(s.balance.maxQueue);
  });

  it('rejects an unknown table target', () => {
    const s = quietState();
    expect(applyCommand(s, { type: 'interact', target: T('t9') })[0]).toMatchObject({
      reason: 'unknownTable',
    });
    expect(s.server.queue).toEqual([]);
  });

  it('clearQueue drops queued actions but not the current one', () => {
    const s = quietState();
    s.server.current = { target: COUNTER, phase: 'walking', remainingMs: 0 };
    applyCommand(s, { type: 'interact', target: TUB });
    applyCommand(s, { type: 'interact', target: T('t1') });
    expect(applyCommand(s, { type: 'clearQueue' })).toEqual([]);
    expect(s.server.queue).toEqual([]);
    expect(s.server.current?.target).toEqual(COUNTER);
  });

  it('does not alias the caller target object', () => {
    const s = quietState();
    const target = { kind: 'table' as const, tableId: 't1' };
    applyCommand(s, { type: 'interact', target });
    target.tableId = 't2';
    expect(s.server.queue[0]).toEqual(T('t1'));
  });
});

describe('after the shift ends', () => {
  it('rejects every command with shiftEnded', () => {
    const s = quietState();
    const p = addParty(s);
    s.phase = 'ended';
    const cmds: Command[] = [
      { type: 'seat', partyId: p.id, tableId: 't1' },
      { type: 'interact', target: COUNTER },
      { type: 'clearQueue' },
    ];
    for (const cmd of cmds) {
      expect(applyCommand(s, cmd)).toEqual([
        { type: 'commandRejected', command: cmd, reason: 'shiftEnded' },
      ]);
    }
    expect(p.status).toBe('inLine');
  });
});
