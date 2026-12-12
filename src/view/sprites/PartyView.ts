import type Phaser from 'phaser';
import type { Party, Vec2 } from '../../sim';
import { chairOffsets, clusterOffsets, tableSize } from '../geometry';
import { drawBubble, partyBubble } from '../icons';
import { C, S, drawHearts, drawPlate, textStyle } from '../palette';
import { EntityView } from './EntityView';

export interface PartyViewInput {
  party: Party;
  /** Where the party belongs (line slot or table centre). */
  home: Vec2;
  /** Capacity of the party's table, if seated. */
  tableCapacity: number | null;
  maxHearts: number;
  selected: boolean;
  /** The server holds this party's dish, so a tap would serve it. */
  canServe: boolean;
}

/** Walking speed of parties between the door, the line and their table (view only). */
const WALK_PX_PER_SEC = 360;

/** A party: members as circles, heart pips, and a status bubble when seated. */
export class PartyView extends EntityView {
  private readonly bubbleText: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, start: Vec2) {
    super(scene, start.x, start.y, 20);
    this.bubbleText = this.addText(0, 0, textStyle(22, S.ink));
  }

  update(input: PartyViewInput, dtMs: number, timeMs: number): void {
    const { party, home, tableCapacity, maxHearts, selected, canServe } = input;

    // Walk toward home at a steady pace.
    const dx = home.x - this.root.x;
    const dy = home.y - this.root.y;
    const dist = Math.hypot(dx, dy);
    const step = (WALK_PX_PER_SEC * dtMs) / 1000;
    if (dist <= step) this.root.setPosition(home.x, home.y);
    else this.root.setPosition(this.root.x + (dx / dist) * step, this.root.y + (dy / dist) * step);
    const arrived = dist <= step;

    const seated = arrived && tableCapacity !== null && party.status !== 'inLine';
    const tint = party.type === 'hurried' ? C.hurried : C.regular;
    const tintDark = party.type === 'hurried' ? C.hurriedDark : C.regularDark;
    const g = this.g;
    g.clear();

    const offsets = seated
      ? chairOffsets(tableCapacity ?? 2).slice(0, party.size)
      : clusterOffsets(party.size);
    const bob = arrived ? 0 : Math.sin(timeMs / 70) * 2.5;

    if (selected && !seated) {
      g.fillStyle(C.select, 0.22);
      g.fillRoundedRect(-66, -50, 132, 100, 22);
      g.lineStyle(4, C.select, 1);
      g.strokeRoundedRect(-66, -50, 132, 100, 22);
    }

    // Plates in front of eating members.
    if (seated && party.status === 'eating') {
      for (const o of offsets) drawPlate(g, o.x * 0.5, o.y * 0.6, 13, true);
    }

    for (const o of offsets) {
      const x = o.x;
      const y = o.y + bob;
      g.fillStyle(0x000000, 0.12);
      g.fillEllipse(x, y + 14, 26, 8);
      g.fillStyle(tint, 1);
      g.fillCircle(x, y, 15);
      g.lineStyle(2.5, tintDark, 1);
      g.strokeCircle(x, y, 15);
      g.fillStyle(C.ink, 1);
      g.fillCircle(x - 5, y - 3, 2.2);
      g.fillCircle(x + 5, y - 3, 2.2);
      if (party.type === 'hurried') {
        // Little speed lines so the type does not rely on colour alone.
        g.lineStyle(2, tintDark, 0.8);
        g.lineBetween(x + 19, y - 6, x + 26, y - 6);
        g.lineBetween(x + 19, y + 1, x + 29, y + 1);
      }
    }

    // Hearts and bubble placement depend on where the party is.
    let heartsY = -48;
    let bubble: Vec2 | null = null;
    if (seated) {
      const { w, h } = tableSize(tableCapacity ?? 2);
      heartsY = -h / 2 - 24;
      bubble = { x: w / 2 - 8, y: -h / 2 - 40 };
    }
    drawHearts(g, 0, heartsY, party.hearts, maxHearts);

    this.bubbleText.setVisible(false);
    const spec = bubble ? partyBubble(party.status, canServe) : null;
    if (bubble && spec) drawBubble(g, this.bubbleText, bubble, spec, timeMs);
  }
}
