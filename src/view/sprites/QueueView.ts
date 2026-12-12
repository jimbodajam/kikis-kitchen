import type Phaser from 'phaser';
import type { GameState, Target, Vec2 } from '../../sim';
import { COUNTER_SIZE, TUB_SIZE, tableSize, targetKey } from '../geometry';
import { C, S, textStyle } from '../palette';

const MARKER_R = 15;

/** Where the first marker for a target goes, and which way repeats stack. */
function markerAnchor(state: GameState, target: Target): { at: Vec2; step: Vec2 } {
  switch (target.kind) {
    case 'table': {
      const tl = state.layout.tables.find((t) => t.id === target.tableId);
      const p = tl?.pos ?? { x: 0, y: 0 };
      const { w, h } = tableSize(tl?.capacity ?? 2);
      return { at: { x: p.x - w / 2 + 4, y: p.y + h / 2 + 2 }, step: { x: 32, y: 0 } };
    }
    case 'counter': {
      const p = state.layout.counter.pos;
      return {
        at: { x: p.x - COUNTER_SIZE.w / 2 - 22, y: p.y - 30 },
        step: { x: 0, y: 32 },
      };
    }
    case 'tub': {
      const p = state.layout.tub.pos;
      return { at: { x: p.x - 40, y: p.y - TUB_SIZE.h / 2 - 20 }, step: { x: 32, y: 0 } };
    }
  }
}

/** Outline of the thing a target refers to, for the "current target" highlight. */
function targetOutline(
  state: GameState,
  target: Target,
): { x: number; y: number; w: number; h: number } {
  switch (target.kind) {
    case 'table': {
      const tl = state.layout.tables.find((t) => t.id === target.tableId);
      const p = tl?.pos ?? { x: 0, y: 0 };
      const { w, h } = tableSize(tl?.capacity ?? 2);
      return { x: p.x, y: p.y, w: w + 24, h: h + 24 };
    }
    case 'counter':
      return { ...state.layout.counter.pos, w: COUNTER_SIZE.w + 20, h: COUNTER_SIZE.h + 20 };
    case 'tub':
      return { ...state.layout.tub.pos, w: TUB_SIZE.w + 20, h: TUB_SIZE.h + 20 };
  }
}

function serviceSpot(state: GameState, target: Target): Vec2 {
  if (target.kind === 'table') {
    return state.layout.tables.find((t) => t.id === target.tableId)?.serviceSpot ?? { x: 0, y: 0 };
  }
  return state.layout[target.kind].serviceSpot;
}

/**
 * Overlay for the server's plan: a dotted route, a glowing outline on the current target,
 * and numbered markers for each queued action.
 */
export class QueueView {
  private readonly under: Phaser.GameObjects.Graphics;
  private readonly over: Phaser.GameObjects.Graphics;
  private readonly labels: Phaser.GameObjects.Text[] = [];

  constructor(private readonly scene: Phaser.Scene) {
    this.under = scene.add.graphics().setDepth(5);
    this.over = scene.add.graphics().setDepth(30);
  }

  /** Marker position of the i-th queued action (for effects). */
  markerPos(state: GameState, index: number): Vec2 | null {
    return this.layoutMarkers(state)[index] ?? null;
  }

  private layoutMarkers(state: GameState): Vec2[] {
    const seen = new Map<string, number>();
    const current = state.server.current?.target;
    if (current) seen.set(targetKey(current), 0);
    return state.server.queue.map((t) => {
      const key = targetKey(t);
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      const { at, step } = markerAnchor(state, t);
      return { x: at.x + step.x * n, y: at.y + step.y * n };
    });
  }

  update(state: GameState, serverPos: Vec2, timeMs: number): void {
    const u = this.under;
    const o = this.over;
    u.clear();
    o.clear();
    const { current, queue } = state.server;

    // Route: dots from the server through each service spot.
    const route: Vec2[] = [serverPos];
    if (current) route.push(serviceSpot(state, current.target));
    for (const t of queue) route.push(serviceSpot(state, t));
    u.fillStyle(C.marker, 0.28);
    for (let i = 0; i < route.length - 1; i++) {
      const a = route[i]!;
      const b = route[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.floor(len / 18);
      for (let k = 1; k < n; k++)
        u.fillCircle(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, 3.5);
    }

    if (current) {
      const r = targetOutline(state, current.target);
      const pulse = 0.55 + 0.35 * Math.sin(timeMs / 160);
      u.fillStyle(C.current, 0.18 + 0.1 * pulse);
      u.fillRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 20);
      o.lineStyle(5, C.current, pulse);
      o.strokeRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 20);
    }

    const markers = this.layoutMarkers(state);
    markers.forEach((m, i) => {
      o.fillStyle(0x000000, 0.15);
      o.fillCircle(m.x + 1.5, m.y + 2.5, MARKER_R);
      o.fillStyle(C.marker, 1);
      o.fillCircle(m.x, m.y, MARKER_R);
      o.lineStyle(2.5, C.white, 1);
      o.strokeCircle(m.x, m.y, MARKER_R);
      const label = this.label(i);
      label
        .setText(String(i + 1))
        .setPosition(m.x, m.y)
        .setVisible(true);
    });
    for (let i = markers.length; i < this.labels.length; i++) this.labels[i]!.setVisible(false);
  }

  private label(i: number): Phaser.GameObjects.Text {
    while (this.labels.length <= i) {
      this.labels.push(
        this.scene.add.text(0, 0, '', textStyle(16, S.white)).setOrigin(0.5).setDepth(31),
      );
    }
    return this.labels[i]!;
  }
}
