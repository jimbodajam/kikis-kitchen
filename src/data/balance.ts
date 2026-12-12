import type { Balance } from '../sim/types';

/** All gameplay tunables. Change feel here, not in sim code. */
export const DEFAULT_BALANCE: Balance = {
  shiftLengthMs: 180_000,
  tipsGoal: 100,
  maxHearts: 5,
  heartDrainPerSec: {
    inLine: 1 / 9,
    reading: 0,
    readyToOrder: 1 / 8,
    waitingForFood: 1 / 10,
    eating: 0,
    readyToPay: 1 / 7,
  },
  drainMultiplier: { regular: 1, hurried: 1.5 },
  tipMultiplier: { regular: 1, hurried: 1.5 },
  heartsOnService: 1,
  readingMs: [3_000, 5_000],
  eatingMs: [6_000, 9_000],
  cookMs: 6_000,
  baseTipPerPerson: 3,
  chainMinLength: 2,
  chainBonusPerStep: 1,
  serverSpeedPxPerSec: 340,
  actionDurationMs: 350,
  handsCapacity: 2,
  maxQueue: 6,
  maxLineLength: 4,
  spawnIntervalMs: { start: 13_000, end: 7_000 },
  firstSpawnMs: 1_500,
  partySizeWeights: [3, 5, 2, 2],
  hurriedChance: 0.3,
};
