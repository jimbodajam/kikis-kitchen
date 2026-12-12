import type { Balance } from '../sim/types';

/**
 * All gameplay tunables. Change feel here, not in sim code.
 *
 * Tuned (Dec 2026) for a gentle first shift: patience drains half as fast as the MVP,
 * guests arrive every 16s at first (9s by the end) with the first one almost at once, and
 * tips are bigger. Over 20 seeds (tests/sim/shift.test.ts, BALANCE_REPORT=1) a deliberately
 * weak beginner bot gets ~85% of the goal with under one walkout, and a greedy bot ~155%.
 */
export const DEFAULT_BALANCE: Balance = {
  shiftLengthMs: 180_000,
  closingMaxMs: 60_000,
  tipsGoal: 120,
  maxHearts: 5,
  heartDrainPerSec: {
    inLine: 1 / 18,
    reading: 0,
    readyToOrder: 1 / 16,
    waitingForFood: 1 / 20,
    eating: 0,
    readyToPay: 1 / 14,
  },
  drainMultiplier: { regular: 1, hurried: 1.5 },
  tipMultiplier: { regular: 1, hurried: 1.5 },
  heartsOnService: 1,
  readingMs: [3_000, 5_000],
  eatingMs: [6_000, 9_000],
  cookMs: 6_000,
  baseTipPerPerson: 5,
  chainMinLength: 2,
  chainBonusPerStep: 1,
  serverSpeedPxPerSec: 340,
  actionDurationMs: 350,
  handsCapacity: 2,
  maxQueue: 6,
  maxLineLength: 4,
  spawnIntervalMs: { start: 16_000, end: 9_000 },
  firstSpawnMs: 800,
  partySizeWeights: [3, 5, 2, 2],
  hurriedChance: 0.3,
};
