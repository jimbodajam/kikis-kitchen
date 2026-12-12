import { describe, expect, it } from 'vitest';
import { createInitialState, tick, TICK_MS, type GameState } from '../../src/sim';
import { chainBot, greedyBot, issue, randomBot, type Bot } from './bots';

/** Play one full shift with a bot, calling check() after every tick. */
function playShift(seed: number, bot: Bot, check?: (s: GameState) => void): GameState {
  const state = createInitialState({ seed });
  let guard = 0;
  while (state.phase === 'playing') {
    issue(state, bot(state));
    tick(state, TICK_MS);
    check?.(state);
    if (++guard > state.balance.shiftLengthMs / TICK_MS + 10) throw new Error('did not end');
  }
  return state;
}

/** Plain checks (not expect) so 20 x 3600 ticks stay fast. Throws on the first breach. */
function assertInvariants(s: GameState): void {
  const fail = (msg: string) => {
    throw new Error(`t=${s.timeMs}: ${msg}`);
  };
  const b = s.balance;
  if (s.server.hands.length > b.handsCapacity) fail('hands over capacity');
  if (s.server.queue.length > b.maxQueue) fail('queue over max');
  if (new Set(s.parties.map((p) => p.id)).size !== s.parties.length) fail('duplicate party');
  for (const t of s.tables) {
    if (t.status === 'occupied') {
      const p = s.parties.find((x) => x.id === t.partyId);
      if (!p) fail(`table ${t.id} occupied by missing party`);
      else if (p.tableId !== t.id) fail(`party ${p.id} does not point back at ${t.id}`);
      else if (p.status === 'inLine') fail(`party ${p.id} seated but inLine`);
      else if (p.size > t.capacity) fail(`party ${p.id} too big for ${t.id}`);
    } else if (t.partyId !== null) fail(`${t.status} table ${t.id} has a party`);
  }
  for (const p of s.parties) {
    if (!(p.hearts >= 0 && p.hearts <= b.maxHearts)) fail(`party ${p.id} hearts ${p.hearts}`);
    if (p.status === 'inLine') {
      if (p.tableId !== null) fail(`party ${p.id} in line with a table`);
    } else if (s.tables.find((t) => t.id === p.tableId)?.partyId !== p.id) {
      fail(`party ${p.id} points at a table that is not theirs`);
    }
  }
  if (s.parties.filter((p) => p.status === 'inLine').length > b.maxLineLength)
    fail('line too long');
}

/** Tracks how long each table has sat unchanged while not free. */
function stuckTracker() {
  const last = new Map<string, { sig: string; since: number }>();
  let worst = 0;
  return {
    check(s: GameState) {
      for (const t of s.tables) {
        const party = s.parties.find((p) => p.id === t.partyId);
        const sig = `${t.status}|${t.partyId}|${party?.status}`;
        const prev = last.get(t.id);
        if (!prev || prev.sig !== sig) last.set(t.id, { sig, since: s.timeMs });
        else if (t.status !== 'free') worst = Math.max(worst, s.timeMs - prev.since);
      }
    },
    get worstMs() {
      return worst;
    },
  };
}

describe('scripted full shift (greedy bot)', () => {
  it('runs to the end, earns tips, never gets stuck, and is deterministic', () => {
    const stuck = stuckTracker();
    const a = playShift(1234, greedyBot, (s) => {
      assertInvariants(s);
      stuck.check(s);
    });
    expect(a.phase).toBe('ended');
    expect(a.timeMs).toBe(a.balance.shiftLengthMs);
    expect(a.tips).toBeGreaterThan(0);
    expect(a.stats.partiesServed).toBeGreaterThan(0);
    // The longest any table can legitimately wait is one full-heart patience drain.
    expect(stuck.worstMs).toBeLessThan(60_000);

    const b = playShift(1234, greedyBot);
    expect(b.tips).toBe(a.tips);
    expect(b.stats).toEqual(a.stats);
  });

  it('different seeds give different shifts', () => {
    const tips = [1, 2, 3, 4].map((seed) => playShift(seed, greedyBot).tips);
    expect(new Set(tips).size).toBeGreaterThan(1);
  });
});

describe('soak: random clicking', () => {
  const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
  it.each(seeds)('seed %i keeps every invariant on every tick', (seed) => {
    const s = playShift(seed, randomBot(seed), assertInvariants);
    expect(s.phase).toBe('ended');
  });
});

describe('balance sanity', () => {
  /** Tips summary over 20 seeds. Run with BALANCE_REPORT=1 to print it. */
  function survey(name: string, bot: Bot) {
    const results = Array.from({ length: 20 }, (_, i) => playShift(100 + i, bot));
    const tips = results.map((s) => s.tips).sort((x, y) => x - y);
    const goal = results[0]!.balance.tipsGoal;
    const avg = (f: (s: GameState) => number) =>
      (results.reduce((n, s) => n + f(s), 0) / results.length).toFixed(1);
    const proc = (globalThis as { process?: NodeLikeProcess }).process;
    if (proc?.env.BALANCE_REPORT) {
      proc.stderr.write(
        `[balance] ${name}: tips min ${tips[0]} / median ${tips[10]} / max ${tips[19]} ` +
          `(goal ${goal}, reached ${tips.filter((x) => x >= goal).length}/20); ` +
          `served ${avg((s) => s.stats.partiesServed)}, walkouts ${avg((s) => s.stats.walkouts)}, ` +
          `bestChain ${avg((s) => s.stats.bestChain)}\n`,
      );
    }
    return { median: tips[10]!, goal };
  }

  it('a simple greedy player gets close to the goal', () => {
    const { median, goal } = survey('greedy', greedyBot);
    expect(median).toBeGreaterThan(goal * 0.7);
    expect(median).toBeLessThan(goal * 1.3);
  });

  it('a chain-aware player usually makes the goal, without crushing it', () => {
    const { median, goal } = survey('chain', chainBot);
    expect(median).toBeGreaterThanOrEqual(goal * 0.9);
    expect(median).toBeLessThan(goal * 1.5);
  });
});

interface NodeLikeProcess {
  env: Record<string, string | undefined>;
  stderr: { write(s: string): void };
}
