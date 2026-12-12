/**
 * Shared simulation contract. The view, input and debug layers depend only on these types
 * plus the functions exported from ./index.ts. Extend freely; avoid breaking changes.
 *
 * Conventions:
 * - All times are milliseconds. All positions are in logical pixels (1280x720 space).
 * - The sim mutates GameState in place. tick() and applyCommand() return the events produced.
 * - Nothing in src/sim may import Phaser or touch the DOM.
 */
import type { Rng } from './rng';

export interface Vec2 {
  x: number;
  y: number;
}

export type TableId = string; // e.g. 't1'
export type PartyId = number;
export type OrderId = number;

export type CustomerType = 'regular' | 'hurried';

/**
 * Party lifecycle:
 * inLine -> (seat command) -> reading -> readyToOrder -> (take order) -> waitingForFood
 *   -> (serve) -> eating -> readyToPay -> (collect) -> removed, table becomes 'dirty'.
 * At 0 hearts in any waiting status the party walks out (removed; table goes 'dirty' if
 * they had been seated and had food, else 'free').
 */
export type PartyStatus =
  'inLine' | 'reading' | 'readyToOrder' | 'waitingForFood' | 'eating' | 'readyToPay';

export interface Party {
  id: PartyId;
  type: CustomerType;
  size: number;
  status: PartyStatus;
  /** 0..balance.maxHearts, fractional. */
  hearts: number;
  /** Counts down for timed statuses (reading, eating). 0 for statuses waiting on the player. */
  statusTimerMs: number;
  tableId: TableId | null;
  orderId: OrderId | null;
  /** Time the party arrived (state.timeMs), for line ordering. */
  arrivedAtMs: number;
}

export type TableStatus = 'free' | 'occupied' | 'dirty';

export interface Table {
  id: TableId;
  capacity: number;
  status: TableStatus;
  partyId: PartyId | null;
}

/** Interaction targets. Each has a service spot in the layout where the server stands. */
export type Target = { kind: 'table'; tableId: TableId } | { kind: 'counter' } | { kind: 'tub' };

export type HandItem =
  { kind: 'dish'; orderId: OrderId; tableId: TableId } | { kind: 'dirty'; fromTableId: TableId };

export interface Ticket {
  orderId: OrderId;
  tableId: TableId;
}

export interface CookingOrder {
  orderId: OrderId;
  tableId: TableId;
  remainingMs: number;
}

export interface Kitchen {
  cooking: CookingOrder[];
  /** Dishes waiting on the counter to be picked up. */
  ready: Ticket[];
}

export type ActionPhase = 'walking' | 'performing';

export interface CurrentAction {
  target: Target;
  phase: ActionPhase;
  /** Only meaningful while performing. */
  remainingMs: number;
}

export interface Server {
  pos: Vec2;
  /** Carried plates / dirty dish stacks. Max balance.handsCapacity. */
  hands: HandItem[];
  /** Order tickets in the apron pocket (do not use hands). Dropped at the counter. */
  tickets: Ticket[];
  /** Pending targets, in order. Max balance.maxQueue (current action not included). */
  queue: Target[];
  current: CurrentAction | null;
}

/**
 * What actually happened when the server arrived at a target. Only the table-facing kinds
 * (takeOrder, serve, collect, clear) count toward chains; counter and tub trips are neutral
 * (they neither extend nor break a chain), so Chain.kind is never 'counter' or 'tub'.
 */
export type ActionKind = 'takeOrder' | 'serve' | 'collect' | 'clear' | 'counter' | 'tub';

export interface Chain {
  kind: ActionKind | null;
  count: number;
}

export interface ShiftStats {
  partiesServed: number;
  walkouts: number;
  bestChain: number;
}

/**
 * playing: normal service.
 * closing: the shift timer has run out. The door is shut (no spawns), and parties still in
 *   line go home without counting as walkouts. Seated parties stay, and the player keeps
 *   serving until every table has paid or left, or until balance.closingMaxMs has passed.
 *   Commands are still accepted.
 * ended: summary time. Every command is rejected.
 */
export type ShiftPhase = 'playing' | 'closing' | 'ended';

export interface GameState {
  timeMs: number;
  phase: ShiftPhase;
  tips: number;
  chain: Chain;
  stats: ShiftStats;
  parties: Party[];
  tables: Table[];
  kitchen: Kitchen;
  server: Server;
  spawnTimerMs: number;
  nextPartyId: PartyId;
  nextOrderId: OrderId;
  balance: Balance;
  layout: Layout;
  rng: Rng;
}

export type Command =
  /** Seating is instant (party walks itself); it is not queued on the server. */
  | { type: 'seat'; partyId: PartyId; tableId: TableId }
  /** Append a target to the server's queue. Meaning is decided on arrival. */
  | { type: 'interact'; target: Target }
  /** Drop all queued (not current) actions. */
  | { type: 'clearQueue' };

export type RejectReason =
  | 'shiftEnded'
  | 'queueFull'
  | 'unknownParty'
  | 'partyNotInLine'
  | 'unknownTable'
  | 'tableNotFree'
  | 'tableTooSmall';

export type FizzleReason = 'nothingToDo' | 'handsFull' | 'wrongDish' | 'nothingToPickUp';

export type GameEvent =
  | { type: 'partyArrived'; partyId: PartyId }
  | { type: 'partySeated'; partyId: PartyId; tableId: TableId }
  | { type: 'partyReadyToOrder'; partyId: PartyId; tableId: TableId }
  | { type: 'orderTaken'; partyId: PartyId; tableId: TableId; orderId: OrderId }
  | { type: 'ordersDropped'; count: number }
  | { type: 'foodReady'; orderId: OrderId; tableId: TableId }
  | { type: 'foodPickedUp'; orderId: OrderId; tableId: TableId }
  | { type: 'foodServed'; partyId: PartyId; tableId: TableId }
  | { type: 'partyReadyToPay'; partyId: PartyId; tableId: TableId }
  /** amount is the base tip; chainBonus is extra on top (both already in state.tips). */
  | {
      type: 'tipEarned';
      partyId: PartyId;
      tableId: TableId;
      amount: number;
      chainBonus: number;
    }
  /** bonus: tips added by this chain step (already included in state.tips). */
  | { type: 'chainIncreased'; kind: ActionKind; count: number; bonus: number }
  | { type: 'partyWalkedOut'; partyId: PartyId; tableId: TableId | null }
  | { type: 'tableCleared'; tableId: TableId }
  | { type: 'dishesDropped'; count: number }
  | { type: 'actionStarted'; target: Target }
  | { type: 'actionFizzled'; target: Target; reason: FizzleReason }
  | { type: 'commandRejected'; command: Command; reason: RejectReason }
  /** The timer ran out: phase is now 'closing'. partiesSentHome = line parties that left. */
  | { type: 'doorClosed'; partiesSentHome: number }
  | { type: 'shiftEnded'; tips: number; goal: number; stats: ShiftStats };

export interface TableLayout {
  id: TableId;
  capacity: number;
  /** Centre of the table graphic. */
  pos: Vec2;
  /** Where the server stands to interact. */
  serviceSpot: Vec2;
}

export interface Layout {
  width: number;
  height: number;
  serverStart: Vec2;
  door: Vec2;
  /** Line slots, front of the line first. */
  lineSlots: Vec2[];
  tables: TableLayout[];
  counter: { pos: Vec2; serviceSpot: Vec2 };
  tub: { pos: Vec2; serviceSpot: Vec2 };
}

export interface Balance {
  shiftLengthMs: number;
  /** Max overtime in the closing phase before the shift ends regardless. */
  closingMaxMs: number;
  tipsGoal: number;
  maxHearts: number;
  /** Hearts lost per second, by status, for a regular customer. 0 = no drain. */
  heartDrainPerSec: Record<PartyStatus, number>;
  /** Multiplier on drain for each customer type. */
  drainMultiplier: Record<CustomerType, number>;
  /** Multiplier on tips for each customer type. */
  tipMultiplier: Record<CustomerType, number>;
  /** Hearts restored when the server takes an order / serves / collects. Capped at max. */
  heartsOnService: number;
  readingMs: [min: number, max: number];
  eatingMs: [min: number, max: number];
  cookMs: number;
  /** tip = round(baseTipPerPerson * size * (hearts / maxHearts) * tipMultiplier[type]) */
  baseTipPerPerson: number;
  /**
   * Chain of N same-kind table actions (N >= chainMinLength) adds chainBonusPerStep * (N - 1).
   * Counter and tub trips don't count and don't break the chain.
   */
  chainMinLength: number;
  chainBonusPerStep: number;
  serverSpeedPxPerSec: number;
  actionDurationMs: number;
  handsCapacity: number;
  maxQueue: number;
  maxLineLength: number;
  /** Spawn interval interpolates linearly from start to end across the shift. */
  spawnIntervalMs: { start: number; end: number };
  firstSpawnMs: number;
  /** Relative weights for party sizes 1..4. */
  partySizeWeights: [number, number, number, number];
  hurriedChance: number;
}
