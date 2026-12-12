import type Phaser from 'phaser';
import type { Party, Vec2 } from '../../sim';
import { chairOffsets, clusterOffsets, tableSize } from '../geometry';
import { drawBubble, partyBubble } from '../icons';
import { C, S, drawHearts, drawPlate, textStyle } from '../palette';
import { EntityView } from './EntityView';
import {
  PERSON_H,
  SEATED_SHOW,
  SIT_H,
  SIT_HIPS,
  art,
  customerArt,
  seatOffsets,
  standingOffsets,
} from '../art';

/** With art, a standing person's feet are this far below the party's position. */
const FEET_Y = PERSON_H / 2;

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
      for (const key of this.looks) {
        const img = this.addSprite(key, 0, 0, 1, 1);
        img.setScale(PERSON_H / img.frame.height);
        this.members.push(img);
      }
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
    // Nearer (lower) parties draw over the ones behind them.
    this.root.setDepth(20 + this.root.y / 1000);

    const seated = arrived && tableCapacity !== null && party.status !== 'inLine';
    const tint = party.type === 'hurried' ? C.hurried : C.regular;
    const tintDark = party.type === 'hurried' ? C.hurriedDark : C.regularDark;
    const g = this.g;
    g.clear();
    const u = this.under;
    u.clear();
    const sprites = this.memberSprites(party);

    const seats = sprites && seated ? seatOffsets(this.scene, tableCapacity ?? 2) : null;
    const offsets = seated
      ? (seats ?? chairOffsets(tableCapacity ?? 2)).slice(0, party.size)
      : sprites
        ? standingOffsets(party.size)
        : clusterOffsets(party.size);
    const inLine = arrived && party.status === 'inLine';
    const bob = arrived ? 0 : Math.sin(timeMs / 70) * 2.5;

    if (selected && !seated) {
      // With sprites the people are taller, so the highlight reaches up to their heads.
      const half = sprites ? FEET_Y + 2 : 50;
      u.fillStyle(C.select, 0.22);
      u.fillRoundedRect(-66, -half, 132, half * 2, 22);
      u.lineStyle(4, C.select, 1);
      u.strokeRoundedRect(-66, -half, 132, half * 2, 22);
    }

    if (sprites) {
      // Draw back members first so nearer ones overlap them.
      const order = offsets.map((o, i) => ({ o, i })).sort((a, b) => a.o.y - b.o.y);
      for (const { o, i } of order) {
        const img = sprites[i];
        if (!img) continue;
        this.art.bringToTop(img);
        img.setVisible(true);
        const look = this.looks?.[i] ?? '';
        const sitKey = seated ? art(this.scene, `${look.replace(/^art:/, '')}-sit`) : null;
        if (sitKey) {
          // Sitting pose: hips on the seat, facing the table (mirrored on the right side).
          if (img.texture.key !== sitKey) img.setTexture(sitKey);
          const onRight = o.x > 0;
          img
            .setCrop()
            .setScale(SIT_H / img.frame.height)
            .setFlipX(onRight)
            .setOrigin(onRight ? 1 - SIT_HIPS.x : SIT_HIPS.x, SIT_HIPS.y)
            .setPosition(o.x, o.y);
          continue;
        }
        if (img.texture.key !== look) {
          img.setTexture(look).setFlipX(false);
          img.setScale(PERSON_H / img.frame.height);
        }
        if (seated) {
          // Head to hips, hips on the chair seat.
          img.setCrop(0, 0, img.frame.width, img.frame.height * SEATED_SHOW);
          img.setOrigin(0.5, SEATED_SHOW).setPosition(o.x, o.y);
        } else {
          img
            .setCrop()
            .setOrigin(0.5, 1)
            .setPosition(o.x, o.y + FEET_Y + bob);
          u.fillStyle(0x000000, 0.14);
          u.fillEllipse(o.x, o.y + FEET_Y, 30, 9);
        }
      }
    }

    // Plates in front of eating members.
    if (seated && party.status === 'eating') {
      // On the table top, in front of each person.
      for (const o of offsets) {
        if (sprites) drawPlate(g, o.x * 0.45, o.y * 0.25 - 2, 10, true);
        else drawPlate(g, o.x * 0.5, o.y * 0.6, 13, true);
      }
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
        g.lineBetween(o.x + 16, o.y - 10 + bob, o.x + 26, o.y - 10 + bob);
        g.lineBetween(o.x + 16, o.y + bob, o.x + 30, o.y + bob);
      }
    }

    let heartsX = 0;
    let heartsY = sprites ? -FEET_Y - 12 : -48;
    // In line with art, hearts sit beside the party so they don't run into the party ahead.
    if (sprites && inLine) {
      heartsX = 116;
      heartsY = -8;
    }
    let bubble: Vec2 | null = null;
    if (seated && seats) {
      const headTop = Math.min(...offsets.map((o) => o.y)) - PERSON_H * SEATED_SHOW;
      heartsY = headTop - 12;
      bubble = { x: 52, y: heartsY - 18 };
    } else if (seated) {
      const { w, h } = tableSize(tableCapacity ?? 2);
      heartsY = -h / 2 - 24;
      bubble = { x: w / 2 - 8, y: -h / 2 - 40 };
    }
    drawHearts(g, heartsX, heartsY, party.hearts, maxHearts);

    this.bubbleText.setVisible(false);
    const spec = bubble ? partyBubble(party.status, canServe) : null;
    if (bubble && spec) drawBubble(g, this.bubbleText, bubble, spec, timeMs);
  }
}
