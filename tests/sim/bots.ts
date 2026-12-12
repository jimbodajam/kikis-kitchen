import {
  applyCommand,
  type ActionKind,
  createRng,
  getLine,
  randInt,
  type Command,
  type GameState,
  type Rng,
  type Table,
  type Target,
} from '../../src/sim';

export type Bot = (state: GameState) => Command[];

/**
 * A simple greedy player. Seats anyone who fits (smallest free table first), and when the
 * server is idle picks the single most useful next action. It never queues ahead.
 */
export const greedyBot: Bot = (state) => playGreedy(state, false);

/**
 * Like greedyBot, but keeps a chain going when it can (a same-kind action, if one is
 * available, beats the usual priority). A stand-in for a player who plans a little.
 */
export const chainBot: Bot = (state) => playGreedy(state, true);

function playGreedy(state: GameState, chainAware: boolean): Command[] {
  const cmds: Command[] = [];
  const free = state.tables
    .filter((t) => t.status === 'free')
    .sort((a, b) => a.capacity - b.capacity);
  for (const party of getLine(state)) {
    const i = free.findIndex((t) => t.capacity >= party.size);
    if (i < 0) continue;
    cmds.push({ type: 'seat', partyId: party.id, tableId: free[i]!.id });
    free.splice(i, 1);
  }

  const s = state.server;
  if (s.current || s.queue.length > 0) return cmds;
  const options = candidates(state);
  const pick = (chainAware && options.find((o) => o.kind === state.chain.kind)) || options[0];
  if (pick) cmds.push({ type: 'interact', target: pick.target });
  return cmds;
}

/** Useful next actions, most urgent first. */
function candidates(state: GameState): { kind: ActionKind; target: Target }[] {
  const s = state.server;
  const b = state.balance;
  const out: { kind: ActionKind; target: Target }[] = [];
  const freeHand = s.hands.length < b.handsCapacity;
  const partyAt = (t: Table) => state.parties.find((p) => p.id === t.partyId);
  const tablesWith = (status: string) =>
    state.tables
      .filter((t) => partyAt(t)?.status === status)
      .sort((a, c) => partyAt(a)!.hearts - partyAt(c)!.hearts);
  const table = (t: Table): Target => ({ kind: 'table', tableId: t.id });

  for (const h of s.hands) {
    if (h.kind !== 'dish') continue;
    const t = state.tables.find((x) => partyAt(x)?.orderId === h.orderId);
    if (t) out.push({ kind: 'serve', target: table(t) });
  }
  if (s.tickets.length > 0 || (freeHand && state.kitchen.ready.length > 0)) {
    out.push({ kind: 'counter', target: { kind: 'counter' } });
  }
  for (const t of tablesWith('readyToPay')) out.push({ kind: 'collect', target: table(t) });
  for (const t of tablesWith('readyToOrder')) out.push({ kind: 'takeOrder', target: table(t) });
  if (freeHand) {
    for (const t of state.tables.filter((x) => x.status === 'dirty')) {
      out.push({ kind: 'clear', target: table(t) });
    }
  }
  if (s.hands.some((h) => h.kind === 'dirty')) out.push({ kind: 'tub', target: { kind: 'tub' } });
  return out;
}

/** A bot that clicks at random, including on things that make no sense. */
export function randomBot(seed: number): Bot {
  const rng: Rng = createRng(seed ^ 0x5eed);
  const tableIds = ['t1', 't2', 't3', 't4', 't9'];
  const pick = <T>(xs: T[]): T => xs[randInt(rng, 0, xs.length - 1)]!;
  return (state) => {
    if (rng() > 0.25) return [];
    const r = rng();
    if (r < 0.35) {
      const ids = state.parties.map((p) => p.id).concat([0, state.nextPartyId + 5]);
      return [{ type: 'seat', partyId: pick(ids), tableId: pick(tableIds) }];
    }
    if (r < 0.95) {
      const targets: Target[] = [
        ...tableIds.map((tableId): Target => ({ kind: 'table', tableId })),
        { kind: 'counter' },
        { kind: 'tub' },
      ];
      return [{ type: 'interact', target: pick(targets) }];
    }
    return [{ type: 'clearQueue' }];
  };
}

/** Feed a bot's commands into the sim. */
export function issue(state: GameState, cmds: Command[]): void {
  for (const c of cmds) applyCommand(state, c);
}
