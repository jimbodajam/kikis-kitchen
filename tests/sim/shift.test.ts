import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '../../src/data/balance';
import { createInitialState, tick, TICK_MS, type Balance, type GameState } from '../../src/sim';
import { beginnerBot, chainBot, greedyBot, issue, randomBot, type Bot } from './bots';

/** Play one full shift (closing included) with a bot, calling check() after every tick. */
function playShift(
  seed: number,
  bot: Bot,
  check?: (s: GameState) => void,
  balance: Balance = DEFAULT_BALANCE,
): GameState {
  const state = createInitialState({ seed, balance });
  const maxTicks = (balance.shiftLengthMs + balance.closingMaxMs) / TICK_MS + 10;
  let guard = 0;
  while (state.phase !== 'ended') {
    issue(state, bot(state));
    tick(state, TICK_MS);
    check?.(state);
    if (++guard > maxTicks) throw new Error('did not end');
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
    expect(a.timeMs).toBeGreaterThanOrEqual(a.balance.shiftLengthMs);
    expect(a.timeMs).toBeLessThanOrEqual(a.balance.shiftLengthMs + a.balance.closingMaxMs);
    expect(a.tips).toBeGreaterThan(0);
    expect(a.stats.partiesServed).toBeGreaterThan(0);
    // The longest any table can legitimately wait is one full-heart patience drain.
    const bal = a.balance;
    const slowest = Math.min(...Object.values(bal.heartDrainPerSec).filter((d) => d > 0));
    expect(stuck.worstMs).toBeLessThan((bal.maxHearts / slowest) * 1000);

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

/**
 * The balance before the beginner-friendly retune (Dec 2026), with the soft close switched
 * off (closingMaxMs 0, so the shift ends at the bell like it used to). The chain rule is the
 * current one; it barely matters for a beginner. Used to calibrate beginnerBot against a real
 * first shift under that balance: 5 served, 7 walkouts, $20.
 */
const LEGACY_BALANCE: Balance = {
  ...DEFAULT_BALANCE,
  closingMaxMs: 0,
  tipsGoal: 100,
  heartDrainPerSec: {
    inLine: 1 / 9,
    reading: 0,
    readyToOrder: 1 / 8,
    waitingForFood: 1 / 10,
    eating: 0,
    readyToPay: 1 / 7,
  },
  baseTipPerPerson: 3,
  spawnIntervalMs: { start: 13_000, end: 7_000 },
  firstSpawnMs: 1_500,
};

describe('balance', () => {
  interface Survey {
    goal: number;
    medianTips: number;
    maxTips: number;
    avgTips: number;
    avgServed: number;
    avgWalkouts: number;
    /** Seeds (of 20) that reached the goal. */
    reached: number;
  }
  /** Summary over 20 seeds. Run with BALANCE_REPORT=1 to print it. */
  function survey(name: string, mkBot: (seed: number) => Bot, balance = DEFAULT_BALANCE): Survey {
    const results = Array.from({ length: 20 }, (_, i) =>
      playShift(100 + i, mkBot(100 + i), undefined, balance),
    );
    const tips = results.map((s) => s.tips).sort((x, y) => x - y);
    const goal = balance.tipsGoal;
    const avg = (f: (s: GameState) => number) =>
      results.reduce((n, s) => n + f(s), 0) / results.length;
    const out: Survey = {
      goal,
      medianTips: tips[10]!,
      maxTips: tips[19]!,
      avgTips: avg((s) => s.tips),
      avgServed: avg((s) => s.stats.partiesServed),
      avgWalkouts: avg((s) => s.stats.walkouts),
      reached: tips.filter((x) => x >= goal).length,
    };
    const proc = (globalThis as { process?: NodeLikeProcess }).process;
    if (proc?.env.BALANCE_REPORT) {
      proc.stderr.write(
        `[balance] ${name}: tips min ${tips[0]} / median ${tips[10]} / max ${tips[19]} ` +
          `avg ${out.avgTips.toFixed(1)} (goal ${goal}, reached ${tips.filter((x) => x >= goal).length}/20); ` +
          `served ${out.avgServed.toFixed(1)}, walkouts ${out.avgWalkouts.toFixed(1)}, ` +
          `bestChain ${avg((s) => s.stats.bestChain).toFixed(1)}\n`,
      );
    }
    return out;
  }

  it('the beginner bot reproduces a real first shift under the legacy balance', () => {
    const r = survey('beginner (legacy)', (seed) => beginnerBot(seed), LEGACY_BALANCE);
    expect(r.avgServed).toBeGreaterThan(3.5);
    expect(r.avgServed).toBeLessThan(6.5);
    expect(r.avgWalkouts).toBeGreaterThan(5.5);
    expect(r.avgWalkouts).toBeLessThan(9.5);
    expect(r.avgTips).toBeGreaterThan(14);
    expect(r.avgTips).toBeLessThan(32);
  });

  it('a struggling beginner reaches the goal about half the time, with few walkouts', () => {
    const r = survey('beginner', (seed) => beginnerBot(seed));
    // A gift game: a first-timer should sometimes win, but not every time.
    expect(r.reached).toBeGreaterThanOrEqual(6);
    expect(r.reached).toBeLessThanOrEqual(14);
    expect(r.avgWalkouts).toBeLessThanOrEqual(3);
  });

  it('a simple greedy player clears the goal comfortably', () => {
    const r = survey('greedy', () => greedyBot);
    expect(r.medianTips).toBeGreaterThanOrEqual(r.goal * 1.4);
    expect(r.avgWalkouts).toBeLessThan(1);
  });

  it('a strong run beats the goal by a wide margin', () => {
    const r = survey('chain', () => chainBot);
    expect(r.medianTips).toBeGreaterThanOrEqual(r.goal * 1.4);
    expect(r.maxTips).toBeGreaterThanOrEqual(r.goal * 1.7);
  });
});

interface NodeLikeProcess {
  env: Record<string, string | undefined>;
  stderr: { write(s: string): void };
}
