import type Phaser from 'phaser';
import type { Party, Vec2 } from '../../sim';
import { chairOffsets, clusterOffsets, tableSize } from '../geometry';
import { drawBubble, partyBubble } from '../icons';
import { C, S, drawHearts, drawPlate, textStyle } from '../palette';
import { EntityView } from './EntityView';
import { customerArt } from '../art';

/** Customer sprites: standing scale, and how much of the body shows when seated. */
const CUSTOMER_SCALE = 0.48;
/** Seated: show head to hips (the top 58% of the sprite), hips on the chair seat. */
const SEATED_SHOW = 0.58;
/** Chair seats sit this far below the chair offsets when the table is drawn with art. */
const SEAT_DY: Record<number, number> = { 2: 30, 4: 30 };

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
  private readonly members: Phaser.GameObjects.Image[] = [];
  private looks: string[] | null = null;

  constructor(scene: Phaser.Scene, start: Vec2) {
    super(scene, start.x, start.y, 20);
    this.bubbleText = this.addText(0, 0, textStyle(22, S.ink));
  }

  /** One sprite per member, picked from the party id so a party keeps its look. */
  private memberSprites(party: Party): Phaser.GameObjects.Image[] | null {
    if (!this.looks) {
      const keys = customerArt(this.scene, party.type);
      if (keys.length === 0) return null;
      this.looks = Array.from(
        { length: party.size },
        (_, i) => keys[(party.id * 7 + i) % keys.length]!,
      );
      for (const key of this.looks) this.members.push(this.addSprite(key, 0, 0, CUSTOMER_SCALE, 1));
    }
    return this.members;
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
    const u = this.under;
    u.clear();
    const sprites = this.memberSprites(party);

    const offsets = seated
      ? chairOffsets(tableCapacity ?? 2).slice(0, party.size)
      : clusterOffsets(party.size);
    const bob = arrived ? 0 : Math.sin(timeMs / 70) * 2.5;

    if (selected && !seated) {
      // With sprites the people are taller, so the highlight reaches up to their heads.
      const top = sprites ? -78 : -50;
      u.fillStyle(C.select, 0.22);
      u.fillRoundedRect(-66, top, 132, 50 - top, 22);
      u.lineStyle(4, C.select, 1);
      u.strokeRoundedRect(-66, top, 132, 50 - top, 22);
    }

    if (sprites) {
      // Draw back members first so nearer ones overlap them.
      const order = offsets.map((o, i) => ({ o, i })).sort((a, b) => a.o.y - b.o.y);
      for (const { o, i } of order) {
        const img = sprites[i];
        if (!img) continue;
        this.art.bringToTop(img);
        if (seated) {
          const seatY = o.y + (SEAT_DY[tableCapacity ?? 2] ?? 30);
          const fh = img.frame.height;
          img.setCrop(0, 0, img.frame.width, fh * SEATED_SHOW);
          img.setOrigin(0.5, SEATED_SHOW).setPosition(o.x, seatY);
        } else {
          img
            .setCrop()
            .setOrigin(0.5, 1)
            .setPosition(o.x, o.y + 24 + bob);
          u.fillStyle(0x000000, 0.14);
          u.fillEllipse(o.x, o.y + 24, 26, 8);
        }
      }
    }

    // Plates in front of eating members.
    if (seated && party.status === 'eating') {
      for (const o of offsets) drawPlate(g, o.x * 0.5, o.y * 0.6, 13, true);
    }

    for (const o of sprites ? [] : offsets) {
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
    if (sprites && party.type === 'hurried') {
      // Speed lines so hurried customers stand out (until they have their own sprites).
      for (const o of seated ? [] : offsets) {
        g.lineStyle(2.5, C.hurriedDark, 0.9);
        g.lineBetween(o.x + 16, o.y - 30 + bob, o.x + 26, o.y - 30 + bob);
        g.lineBetween(o.x + 16, o.y - 20 + bob, o.x + 30, o.y - 20 + bob);
      }
    }

    let heartsY = sprites ? -96 : -48;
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
