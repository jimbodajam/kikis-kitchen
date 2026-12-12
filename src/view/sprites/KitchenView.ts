import type Phaser from 'phaser';
import type { Kitchen } from '../../sim';
import { COUNTER_SIZE } from '../geometry';
import { C, S, drawPlate, textStyle } from '../palette';
import { EntityView } from './EntityView';

const SLOTS = 4;
const SLOT_GAP = 44;

/** Kitchen counter: pots on the stove for cooking orders, plates on the pass when ready. */
export class KitchenView extends EntityView {
  private readonly counts: Phaser.GameObjects.Text;
  private readonly plateLabels: Phaser.GameObjects.Text[] = [];
  private readonly more: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, pos: { x: number; y: number }) {
    super(scene, pos.x, pos.y, 10);
    const { w, h } = COUNTER_SIZE;
    const title = this.addText(-w / 2, -h / 2 - 16, textStyle(17, S.ink));
    title.setText('Kitchen').setOrigin(0, 0.5);
    this.counts = this.addText(w / 2, -h / 2 - 15, textStyle(14, S.inkSoft));
    this.counts.setOrigin(1, 0.5);
    for (let i = 0; i < SLOTS; i++) this.plateLabels.push(this.addText(0, 0, textStyle(11, S.ink)));
    this.more = this.addText(w / 2 - 6, 0, textStyle(13, S.ink));
  }

  update(kitchen: Kitchen, cookMs: number, timeMs: number): void {
    const { w, h } = COUNTER_SIZE;
    const g = this.g;
    g.clear();

    g.fillStyle(C.wallDark, 1);
    g.fillRoundedRect(-w / 2, -h / 2 + 6, w, h, 14);
    g.fillStyle(C.counter, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 14);
    // Stove (back half).
    g.fillStyle(0x6e5a5e, 1);
    g.fillRoundedRect(-w / 2 + 8, -h / 2 + 8, w - 16, h / 2 - 12, 10);
    // Pass (front half).
    g.fillStyle(C.counterTop, 1);
    g.fillRoundedRect(-w / 2 + 8, 4, w - 16, h / 2 - 12, 10);

    const x0 = -((SLOTS - 1) * SLOT_GAP) / 2 - 8;
    const stoveY = -h / 4 + 2;
    for (let i = 0; i < SLOTS; i++) {
      const x = x0 + i * SLOT_GAP;
      const order = kitchen.cooking[i];
      g.fillStyle(0x4a3c40, 1);
      g.fillCircle(x, stoveY, 16);
      if (order) {
        const progress = 1 - Math.max(0, Math.min(1, order.remainingMs / cookMs));
        g.fillStyle(0x9a8a8c, 1);
        g.fillCircle(x, stoveY, 13);
        g.lineStyle(4, C.food, 1);
        g.beginPath();
        g.arc(x, stoveY, 16, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2, false);
        g.strokePath();
        // Steam.
        const s = (timeMs / 400 + i) % 1;
        g.fillStyle(C.white, 0.6 * (1 - s));
        g.fillCircle(x - 3, stoveY - 18 - s * 12, 3 + s * 2);
      }
    }

    const passY = h / 4 + 2;
    for (let i = 0; i < SLOTS; i++) {
      const x = x0 + i * SLOT_GAP;
      const ready = kitchen.ready[i];
      const label = this.plateLabels[i];
      if (ready) drawPlate(g, x, passY, 15, true);
      label?.setText(ready ? ready.tableId.replace(/^t/, 'T') : '').setPosition(x, passY + 17);
    }
    const extra = Math.max(0, kitchen.ready.length - SLOTS);
    this.more.setText(extra ? `+${extra}` : '').setPosition(w / 2 - 14, passY);

    const parts: string[] = [];
    if (kitchen.cooking.length) parts.push(`${kitchen.cooking.length} cooking`);
    if (kitchen.ready.length) parts.push(`${kitchen.ready.length} ready`);
    this.counts.setText(parts.join(' · '));
  }
}
