import type Phaser from 'phaser';
import type { Table, TableLayout } from '../../sim';
import { chairOffsets, tableSize } from '../geometry';
import { dirtyBubble, drawBubble } from '../icons';
import { C, S, drawDishStack, textStyle } from '../palette';
import { drawGlow } from './glow';
import { EntityView } from './EntityView';
import { art } from '../art';

/**
 * How each table sprite is placed: display width (so its chairs land on chairOffsets) and
 * the vertical origin (so the table top's centre sits at the table position).
 */
const TABLE_ART = {
  2: { id: 'table-2', width: 214, originY: 0.22 },
  4: { id: 'table-4', width: 272, originY: 0.25 },
} as const;

export interface TableViewInput {
  table: Table;
  /** A party in line is selected and would fit here. */
  seatable: boolean;
  /** A party in line is selected but it would not fit here. */
  dimmed: boolean;
  /** A tap here now would do something useful (seat, order, serve, pay, clear). */
  actionable: boolean;
  /** Dirty, and the server has a free hand to take the dishes. */
  canClear: boolean;
}

/** A table with its chairs, capacity label and (when dirty) a dish stack. */
export class TableView extends EntityView {
  private readonly label: Phaser.GameObjects.Text;
  private readonly seats: Phaser.GameObjects.Text;
  private readonly bubbleText: Phaser.GameObjects.Text;
  private readonly sprite: Phaser.GameObjects.Image | null = null;

  constructor(
    scene: Phaser.Scene,
    readonly layout: TableLayout,
  ) {
    super(scene, layout.pos.x, layout.pos.y, 10);
    const { h } = tableSize(layout.capacity);
    this.label = this.addText(0, 0, textStyle(18, S.inkSoft));
    this.label.setText(layout.id.replace(/^t/, 'T')).setAlpha(0.7);
    this.seats = this.addText(0, h / 2 + 22, textStyle(14, S.inkSoft));
    this.seats.setText(`${layout.capacity} seats`);
    this.bubbleText = this.addText(0, 0, textStyle(22, S.ink));
    const spec = TABLE_ART[layout.capacity <= 2 ? 2 : 4];
    const key = art(scene, spec.id);
    if (key) {
      this.sprite = this.addSprite(key, 0, 0, 1, spec.originY);
      this.sprite.setScale(spec.width / this.sprite.width);
      this.seats.setY(this.sprite.displayHeight * (1 - spec.originY) + 12);
    }
  }

  update(input: TableViewInput, timeMs: number): void {
    const { table, seatable, dimmed, actionable, canClear } = input;
    const { w, h } = tableSize(table.capacity);
    const g = this.g;
    g.clear();
    const u = this.under;
    u.clear();
    // With art, glows wrap the whole sprite (chairs and legs too).
    const gw = this.sprite ? this.sprite.displayWidth - 8 : w + 84;
    const gh = this.sprite ? this.sprite.displayHeight + 20 : h + 40;
    const gy = this.sprite ? this.sprite.displayHeight * (0.5 - this.sprite.originY) : 0;

    if (actionable && !seatable) drawGlow(u, gw, gh, timeMs, 26, 0, gy);
    if (seatable) {
      const pulse = 0.25 + 0.15 * Math.sin(timeMs / 180);
      const sw = this.sprite ? gw : w + 88;
      const sh = this.sprite ? gh : h + 44;
      u.fillStyle(C.select, pulse);
      u.fillRoundedRect(-sw / 2, gy - sh / 2, sw, sh, 26);
      u.lineStyle(4, C.select, 0.9);
      u.strokeRoundedRect(-sw / 2, gy - sh / 2, sw, sh, 26);
    }

    if (!this.sprite) {
      // Chairs.
      for (const c of chairOffsets(table.capacity)) {
        g.fillStyle(C.chair, 1);
        g.fillRoundedRect(c.x - 15, c.y - 15, 30, 30, 9);
        g.fillStyle(C.woodDark, 0.4);
        g.fillRoundedRect(c.x - 15, c.y + 9, 30, 6, 3);
      }

      // Table top.
      g.fillStyle(C.woodDark, 1);
      g.fillRoundedRect(-w / 2, -h / 2 + 5, w, h, 14);
      g.fillStyle(table.status === 'dirty' ? C.woodLight : C.wood, 1);
      g.fillRoundedRect(-w / 2, -h / 2, w, h, 14);
      g.lineStyle(2, C.woodLight, 0.8);
      g.strokeRoundedRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 10);
    }

    if (table.status === 'dirty') {
      drawDishStack(g, -w / 6, 6, 17);
      drawDishStack(g, w / 5, 2, 14);
      g.fillStyle(C.dirtyDark, 0.5);
      g.fillCircle(w / 2 - 18, -h / 2 + 16, 3);
      g.fillCircle(-w / 2 + 20, h / 2 - 14, 2.5);
    }

    this.bubbleText.setVisible(false);
    if (table.status === 'dirty') {
      drawBubble(
        g,
        this.bubbleText,
        { x: w / 2 - 8, y: -h / 2 - 40 },
        dirtyBubble(canClear),
        timeMs,
      );
    }

    this.label.setVisible(table.status === 'free');
    this.root.setAlpha(dimmed ? 0.55 : 1);
  }
}
