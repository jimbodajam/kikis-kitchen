import Phaser from 'phaser';
import { installDebugHook, type DebugHookHandle } from '../../debug';
import { InputMapper } from '../../input/InputMapper';
import { canSeat, type UiAction } from '../../input/hitTest';
import {
  TICK_MS,
  applyCommand,
  createInitialState,
  tick,
  type Command,
  type GameEvent,
  type GameState,
  type PartyId,
  type Target,
} from '../../sim';
import { actionableTargets, nextHint, shouldShowHint, type Actionable } from '../coach';
import { buildFixture } from '../fixture';
import { banner, bounce, flash, floatText, popup, puff, shake, tapRipple } from '../fx';
import { COUNTER_SIZE, TUB_SIZE, partyHomePos, tableSize, targetKey, targetPos } from '../geometry';
import { HintBar } from '../HintBar';
import { Hud } from '../Hud';
import { IntroCard } from '../IntroCard';
import { Prefs } from '../prefs';
import { C, S, textStyle } from '../palette';
import { ART_HEIGHT, FLOOR_TILE_SCALE, art, artSize } from '../art';
import type { EntityView } from '../sprites/EntityView';
import { KitchenView } from '../sprites/KitchenView';
import { PartyView } from '../sprites/PartyView';
import { QueueView } from '../sprites/QueueView';
import { ServerView } from '../sprites/ServerView';
import { TableView } from '../sprites/TableView';
import { TubView } from '../sprites/TubView';

export interface ShiftData {
  seed: number;
  /** Dev-only frozen fixture variant (0 = a real shift). */
  fixture?: number;
  /** Dev-only: loop sample effects over the fixture. */
  demoFx?: boolean;
  /** Show the How to play card before the clock starts (first shift from the title). */
  intro?: boolean;
}

/** Longest frame we simulate in one go (avoids a burst of ticks after a tab switch). */
const MAX_FRAME_MS = 250;
const DEV = import.meta.env.DEV;

const REJECT_TEXT: Partial<Record<string, string>> = {
  queueFull: 'Queue full!',
  tableTooSmall: 'Too small',
  tableNotFree: 'Not ready yet',
};

const FIZZLE_TEXT: Record<string, string> = {
  nothingToDo: 'Nothing to do',
  handsFull: 'Hands full',
  wrongDish: 'Wrong dish',
  nothingToPickUp: 'Nothing ready',
};

/**
 * One shift. Owns the GameState, advances it with a fixed-timestep accumulator, and
 * draws it every frame. The view never mutates state: input goes through applyCommand.
 */
export class ShiftScene extends Phaser.Scene {
  private state!: GameState;
  private seed = 0;
  private frozen = false;
  private paused = false;
  private ending = false;
  private accMs = 0;
  private viewMs = 0;
  /** Real-time multiplier (debug hook / tests). 0 = only advance() moves time. */
  private timeScale = 1;
  private debug: DebugHookHandle | null = null;

  private mapper!: InputMapper;
  private hud!: Hud;
  private hintBar!: HintBar;
  private intro!: IntroCard;
  private readonly prefs = new Prefs();
  /** Hints follow the player for the whole first shift; later only when they look stuck. */
  private firstShift = true;
  private hintsOn = true;
  /** How long something has been worth tapping without a successful command. */
  private idleMs = 0;
  private actionable: Actionable[] = [];
  private server!: ServerView;
  private kitchen!: KitchenView;
  private tub!: TubView;
  private queue!: QueueView;
  private tables = new Map<string, TableView>();
  private parties = new Map<PartyId, PartyView>();

  constructor() {
    super('Shift');
  }

  init(data: ShiftData): void {
    this.seed = data.seed;
    this.frozen = !!data.fixture;
    this.state = data.fixture
      ? buildFixture(data.fixture)
      : createInitialState({ seed: data.seed });
    this.paused = false;
    this.ending = false;
    this.accMs = 0;
    this.viewMs = 0;
    this.timeScale = 1;
    this.idleMs = 0;
    this.firstShift = this.prefs.firstShift;
    this.hintsOn = this.prefs.hintsOn;
    this.tables = new Map();
    this.parties = new Map();
    if (DEV)
      console.info(
        `[kiki] shift start seed=${data.seed}${data.fixture ? ` fixture=${data.fixture}` : ''}`,
      );
  }

  create(data: ShiftData): void {
    const s = this.state;
    this.drawRoom();

    for (const tl of s.layout.tables) this.tables.set(tl.id, new TableView(this, tl));
    this.kitchen = new KitchenView(this, s.layout.counter.pos);
    this.tub = new TubView(this, s.layout.tub.pos);
    this.queue = new QueueView(this);
    this.server = new ServerView(this, s.server.pos);
    // Parties already present at start (fixtures) appear in place; later ones walk in.
    for (const p of s.parties) this.parties.set(p.id, new PartyView(this, partyHomePos(s, p)));
    this.hud = new Hud(this);
    this.hintBar = new HintBar(this);
    this.intro = new IntroCard(this);

    this.mapper = new InputMapper(this, () => this.state, {
      // Keep issue() outside the optional call: `debug?.record(issue(cmd))` would skip
      // issuing entirely whenever the hook is absent (i.e. in production).
      issue: (cmd) => {
        const events = this.issue(cmd);
        this.debug?.recordEvents(events);
      },
      onUi: (a) => this.onUi(a),
      // While the How to play card is open, any tap just closes it.
      capture: () => {
        if (!this.intro.isOpen) return false;
        this.intro.hide();
        return true;
      },
      isBlocked: () => this.paused || this.ending || this.state.phase === 'ended',
      onTap: (x, y, hit) => tapRipple(this, x, y, hit ? C.marker : C.inkSoft),
    });

    if (this.frozen) {
      // Show the selection highlight in the fixture too.
      const firstHurried = s.parties.find((p) => p.status === 'inLine' && p.type === 'hurried');
      if (firstHurried) this.mapper.selection = firstHurried.id;
      this.add
        .text(1270, 712, `FIXTURE ${data.fixture} (frozen, dev only)`, textStyle(14, S.inkSoft))
        .setOrigin(1, 1)
        .setDepth(90);
    }

    if (!this.frozen) {
      this.debug = installDebugHook({
        getState: () => this.state,
        issue: (cmd) => this.issue(cmd),
        advance: (ms) => this.advance(ms),
        setTimeScale: (n) => {
          this.timeScale = n;
        },
      });
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.debug?.uninstall();
        this.debug = null;
      });
    }

    this.sync(0);
    if (data.intro) this.intro.show(true);
    if (this.frozen && s.phase === 'closing') {
      // Fixture 3: replay the soft-close moment so its banner can be checked.
      this.handleEvents([{ type: 'doorClosed', partiesSentHome: 2 }]);
    }
    if (this.frozen && data.demoFx) {
      // Fire every sample effect at once, in slow motion, so a screenshot can catch them.
      this.tweens.timeScale = 0.06;
      this.demoEffects();
    }
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta, MAX_FRAME_MS);
    this.viewMs += dt;
    const live = !this.frozen && !this.paused && !this.intro.isOpen && this.running();
    if (live) {
      this.accMs += dt * this.timeScale;
      const events: GameEvent[] = [];
      while (this.accMs >= TICK_MS && this.running()) {
        events.push(...tick(this.state, TICK_MS));
        this.accMs -= TICK_MS;
      }
      this.debug?.recordEvents(events);
      this.handleEvents(events);
    }
    this.actionable = actionableTargets(this.state);
    if (live) this.idleMs = this.actionable.length > 0 ? this.idleMs + dt : 0;
    this.sync(dt);
  }

  /** Send a command to the sim and play the effects of its events. */
  private issue(cmd: Command): GameEvent[] {
    const events = applyCommand(this.state, cmd);
    if (DEV) console.info('[kiki] command', JSON.stringify(cmd), '->', JSON.stringify(events));
    if (!events.some((e) => e.type === 'commandRejected')) this.idleMs = 0;
    this.handleEvents(events);
    return events;
  }

  private onUi(action: UiAction): void {
    if (this.ending) return;
    switch (action) {
      case 'togglePause':
        this.paused = !this.paused;
        break;
      case 'openHelp':
        this.intro.show(false);
        break;
      case 'toggleHints':
        this.hintsOn = !this.hintsOn;
        this.prefs.hintsOn = this.hintsOn;
        // Turning hints on is a request for help: show one right away.
        if (this.hintsOn) this.idleMs = Number.POSITIVE_INFINITY;
        break;
    }
  }

  /** True until the shift has fully ended (playing or closing). A method, so TS does not
   * narrow the phase across tick() calls that mutate it. */
  private running(): boolean {
    return this.state.phase !== 'ended';
  }

  /** Synchronously step the sim (debug hook / tests). */
  private advance(ms: number): GameEvent[] {
    const events: GameEvent[] = [];
    let left = ms;
    while (left > 0 && this.running()) {
      const step = Math.min(TICK_MS, left);
      events.push(...tick(this.state, step));
      left -= step;
    }
    this.handleEvents(events);
    return events;
  }

  // ---------------------------------------------------------------- rendering

  private drawRoom(): void {
    const g = this.add.graphics().setDepth(0);
    const { width, height, door, lineSlots } = this.state.layout;
    const room = art(this, 'room');
    const floor = art(this, 'floor');
    if (room) {
      this.add.image(0, 0, room).setOrigin(0).setDisplaySize(width, height).setDepth(-1);
    } else if (floor) {
      // Stored at 512px; shown at 256px per tile.
      this.add
        .tileSprite(0, 0, width, height, floor)
        .setOrigin(0)
        .setTileScale(FLOOR_TILE_SCALE)
        .setDepth(-1)
        // Faded into the cream background so labels, bubbles and people stay readable.
        .setAlpha(0.45);
    } else {
      g.fillStyle(C.floor, 1);
      g.fillRect(0, 0, width, height);
      g.lineStyle(2, C.floorLine, 1);
      for (let x = 0; x <= width; x += 80) g.lineBetween(x, 0, x, height);
      for (let y = 40; y <= height; y += 80) g.lineBetween(0, y, width, y);
    }

    const first = lineSlots[0] ?? { x: 110, y: 160 };
    const last = lineSlots[lineSlots.length - 1] ?? first;
    // The painted room has its own kitchen tiles and queue rug.
    if (!room) {
      // Kitchen corner tiles.
      g.fillStyle(0xefe6dc, 1);
      g.fillRect(900, 64, 380, 200);
      g.lineStyle(1, 0xdccfc2, 1);
      for (let x = 900; x <= 1280; x += 32) g.lineBetween(x, 64, x, 264);
      for (let y = 64; y <= 264; y += 32) g.lineBetween(900, y, 1280, y);

      // Waiting rug along the line slots.
      g.fillStyle(0xf3c9b4, 0.6);
      g.fillRoundedRect(first.x - 82, first.y - 78, 164, last.y - first.y + 150, 26);
      g.lineStyle(3, 0xe9a98c, 0.7);
      g.strokeRoundedRect(first.x - 74, first.y - 70, 148, last.y - first.y + 134, 22);
    }
    this.add
      // Above the rug: the door sits at its bottom end.
      .text(first.x, first.y - 90, 'Waiting', textStyle(15, S.inkSoft))
      .setOrigin(0.5)
      .setDepth(1);

    // Door.
    const doorArt = art(this, 'door');
    if (doorArt) {
      const d = artSize(this, doorArt, ART_HEIGHT.door);
      this.add
        .image(door.x, height - 4, doorArt)
        .setScale(d.scale)
        .setOrigin(0.5, 1)
        .setDepth(1);
    } else {
      g.fillStyle(C.wallDark, 1);
      g.fillRoundedRect(door.x - 44, door.y - 30, 88, 80, 10);
      g.fillStyle(0xa8723f, 1);
      g.fillRoundedRect(door.x - 36, door.y - 22, 72, 72, 8);
      g.fillStyle(C.gold, 1);
      g.fillCircle(door.x + 22, door.y + 14, 4);
    }
    this.add
      .text(door.x + 76, door.y + 10, 'Door', textStyle(15, S.inkSoft))
      .setOrigin(0.5)
      .setDepth(1);
  }

  private sync(dtMs: number): void {
    const s = this.state;
    const t = this.viewMs;
    this.mapper.validate(s);
    const selected = s.parties.find((p) => p.id === this.mapper.selection) ?? null;
    const glow = (t: Target) => this.actionable.find((a) => targetKey(a.target) === targetKey(t));
    const freeHand = s.server.hands.length < s.balance.handsCapacity;

    for (const table of s.tables) {
      const seatable = !!selected && canSeat(s, selected.id, table.id);
      this.tables.get(table.id)?.update(
        {
          table,
          seatable,
          dimmed: !!selected && !seatable,
          actionable: !!glow({ kind: 'table', tableId: table.id }),
          canClear: table.status === 'dirty' && freeHand,
        },
        t,
      );
    }

    const alive = new Set<PartyId>();
    for (const party of s.parties) {
      alive.add(party.id);
      let view = this.parties.get(party.id);
      if (!view) {
        view = new PartyView(this, s.layout.door);
        this.parties.set(party.id, view);
      }
      const table = party.tableId ? s.tables.find((x) => x.id === party.tableId) : undefined;
      view.update(
        {
          party,
          home: partyHomePos(s, party),
          tableCapacity: table?.capacity ?? null,
          maxHearts: s.balance.maxHearts,
          selected: party.id === this.mapper.selection,
          canServe:
            party.status === 'waitingForFood' &&
            s.server.hands.some((h) => h.kind === 'dish' && h.orderId === party.orderId),
        },
        dtMs,
        t,
      );
    }
    for (const [id, view] of this.parties) {
      if (alive.has(id)) continue;
      // Left normally (paid): fade out where they sat.
      this.parties.delete(id);
      this.tweens.add({
        targets: view.root,
        alpha: 0,
        y: view.y - 20,
        duration: 400,
        onComplete: () => view.destroy(),
      });
    }

    const counter = glow({ kind: 'counter' });
    this.kitchen.update(
      {
        kitchen: s.kitchen,
        cookMs: s.balance.cookMs,
        actionable: !!counter,
        tickets: s.server.tickets.length,
        canPickUp: !!counter?.reasons.includes('pickup'),
      },
      t,
    );
    this.tub.update(!!glow({ kind: 'tub' }), t);
    this.server.update(s.server, s.balance.handsCapacity, dtMs, t);
    this.queue.update(s, { x: this.server.x, y: this.server.y }, t);
    this.hud.update(s, this.paused && !this.intro.isOpen, this.hintsOn);
    this.intro.update(t);
    const hint = nextHint(s, this.mapper.selection);
    const show =
      !this.ending &&
      !this.intro.isOpen &&
      shouldShowHint({
        hint,
        hintsOn: this.hintsOn,
        // A frozen fixture always shows its hint, for screenshots.
        firstShift: this.firstShift || this.frozen,
        idleMs: this.idleMs,
      });
    this.hintBar.update(show ? hint : null, dtMs);
  }

  // ---------------------------------------------------------------- events

  private targetView(target: Target): EntityView | undefined {
    if (target.kind === 'table') return this.tables.get(target.tableId);
    return target.kind === 'counter' ? this.kitchen : this.tub;
  }

  private targetSize(target: Target): { w: number; h: number } {
    if (target.kind === 'table') {
      const tl = this.state.layout.tables.find((t) => t.id === target.tableId);
      return tableSize(tl?.capacity ?? 2);
    }
    return target.kind === 'counter' ? COUNTER_SIZE : TUB_SIZE;
  }

  private tablePos(tableId: string): { x: number; y: number } {
    return targetPos(this.state, { kind: 'table', tableId });
  }

  private handleEvents(events: GameEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case 'tipEarned': {
          const p = this.tablePos(e.tableId);
          floatText(this, p.x, p.y - 30, `+$${e.amount}`);
          if (e.chainBonus > 0)
            floatText(this, p.x, p.y + 6, `+$${e.chainBonus} chain`, S.chain, 22, 220);
          break;
        }
        case 'chainIncreased':
          if (e.count >= 2) popup(this, this.server.x, this.server.y - 80, `Chain ×${e.count}!`);
          break;
        case 'partyWalkedOut': {
          const view = this.parties.get(e.partyId);
          const at = view
            ? { x: view.x, y: view.y }
            : e.tableId
              ? this.tablePos(e.tableId)
              : this.state.layout.door;
          puff(this, at.x, at.y);
          view?.destroy();
          this.parties.delete(e.partyId);
          break;
        }
        case 'actionFizzled': {
          const view = this.targetView(e.target);
          if (view) shake(this, view.fx);
          const p = targetPos(this.state, e.target);
          const sz = this.targetSize(e.target);
          flash(this, p.x, p.y, sz.w + 16, sz.h + 16);
          floatText(
            this,
            this.server.x,
            this.server.y - 50,
            FIZZLE_TEXT[e.reason] ?? '?',
            S.danger,
            20,
          );
          break;
        }
        case 'commandRejected':
          this.onRejected(e.command, e.reason);
          break;
        case 'orderTaken':
        case 'foodServed':
        case 'tableCleared': {
          if (e.type === 'orderTaken') this.server.showPose('hero-notepad', 900, this.viewMs);
          const v = this.tables.get(e.tableId);
          if (v) bounce(this, v.fx);
          break;
        }
        case 'ordersDropped':
        case 'foodReady':
          bounce(this, this.kitchen.fx);
          break;
        case 'dishesDropped':
          bounce(this, this.tub.fx);
          break;
        case 'doorClosed':
          banner(this, 'Last orders!', 'The door is closed. Finish your tables');
          break;
        case 'shiftEnded':
          if (!this.frozen) this.prefs.markFirstShiftDone();
          this.ending = true;
          this.time.delayedCall(1200, () =>
            this.scene.start('Summary', {
              tips: e.tips,
              goal: e.goal,
              stats: e.stats,
              seed: this.seed,
            }),
          );
          break;
        default:
          break;
      }
    }
  }

  private onRejected(cmd: Command, reason: string): void {
    const text = REJECT_TEXT[reason];
    if (cmd.type === 'seat') {
      const pv = this.parties.get(cmd.partyId);
      if (pv) bounce(this, pv.fx);
      const tv = this.tables.get(cmd.tableId);
      if (tv) bounce(this, tv.fx);
      const p = this.tablePos(cmd.tableId);
      if (text) floatText(this, p.x, p.y - 20, text, S.inkSoft, 20);
      return;
    }
    bounce(this, this.server.fx);
    if (cmd.type === 'interact' && reason !== 'queueFull') {
      const v = this.targetView(cmd.target);
      if (v) bounce(this, v.fx);
    }
    if (text) floatText(this, this.server.x, this.server.y - 50, text, S.inkSoft, 20);
  }

  /** Dev-only: play one of each effect over a fixture so they can be eyeballed. */
  private demoEffects(): void {
    const samples: GameEvent[][] = [
      [
        { type: 'tipEarned', partyId: 5, tableId: 't4', amount: 12, chainBonus: 2 },
        { type: 'chainIncreased', kind: 'collect', count: 3, bonus: 2 },
      ],
      [{ type: 'partyWalkedOut', partyId: 6, tableId: null }],
      [{ type: 'actionFizzled', target: { kind: 'table', tableId: 't2' }, reason: 'handsFull' }],
      [
        {
          type: 'commandRejected',
          command: { type: 'seat', partyId: 2, tableId: 't1' },
          reason: 'tableTooSmall',
        },
      ],
    ];
    this.handleEvents(samples.flat());
  }
}
