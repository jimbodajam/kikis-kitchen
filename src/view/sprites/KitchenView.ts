import type Phaser from 'phaser';
import type { Kitchen } from '../../sim';
import { COUNTER_SIZE } from '../geometry';
import { C, S, drawPlate, textStyle } from '../palette';
import { EntityView } from './EntityView';
import { drawGlow } from './glow';
import { ART_HEIGHT, art, artSize } from '../art';

export interface KitchenViewInput {
  kitchen: Kitchen;
  cookMs: number;
  /** Tapping the kitchen now would drop tickets or pick up food. */
  actionable: boolean;
  /** Order tickets in the server's pocket. */
  tickets: number;
  /** Food is ready and the server has a free hand (and is not already heading here). */
  canPickUp: boolean;
}

type Chip = { text: string; tone: 'soft' | 'tap' };

const SLOTS = 4;
const SLOT_GAP = 44;

/** Kitchen counter: pots on the stove for cooking orders, plates on the pass when ready. */
export class KitchenView extends EntityView {
  private readonly chips: Phaser.GameObjects.Text[] = [];
  private readonly plateLabels: Phaser.GameObjects.Text[] = [];
  private readonly more: Phaser.GameObjects.Text;
  private readonly hasArt: boolean;

  constructor(scene: Phaser.Scene, pos: { x: number; y: number }) {
    super(scene, pos.x, pos.y, 10);
    const { w, h } = COUNTER_SIZE;
    const key = art(scene, 'counter');
    this.hasArt = key !== null;
    if (key) this.addSprite(key, 0, 6, artSize(scene, key, ART_HEIGHT.counter).scale, 0.56);
    const title = this.addText(-w / 2, -h / 2 - 24, textStyle(20, S.ink));
    title.setText('Kitchen').setOrigin(0, 0.5).setVisible(!this.hasArt);
    for (let i = 0; i < 3; i++)
      this.chips.push(this.addText(0, 0, textStyle(18, S.ink)).setOrigin(1, 0.5));
    for (let i = 0; i < SLOTS; i++) this.plateLabels.push(this.addText(0, 0, textStyle(11, S.ink)));
    this.more = this.addText(w / 2 - 6, 0, textStyle(13, S.ink));
  }

  update(input: KitchenViewInput, timeMs: number): void {
    const { kitchen, cookMs } = input;
    const { w, h } = COUNTER_SIZE;
    const g = this.g;
    g.clear();
    this.under.clear();
    if (input.actionable) drawGlow(this.under, w + 24, h + 16, timeMs, 20);

    if (!this.hasArt) {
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
    }

    const x0 = -((SLOTS - 1) * SLOT_GAP) / 2 - 8;
    const stoveY = -h / 4 + 2;
    for (let i = 0; i < SLOTS; i++) {
      const x = x0 + i * SLOT_GAP;
      const order = kitchen.cooking[i];
      // With art the stove is in the picture, so only active pots are drawn.
      if (this.hasArt && !order) continue;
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

    this.drawChips(input, timeMs);
  }

  /** Plain-words status under the counter: "Cooking 2", "Ready 1 → tap!". */
  private drawChips(input: KitchenViewInput, timeMs: number): void {
    const { kitchen } = input;
    const chips: Chip[] = [];
    if (input.tickets > 0 && input.actionable)
      chips.push({ text: 'Drop orders → tap!', tone: 'tap' });
    if (kitchen.ready.length > 0) {
      chips.push(
        input.canPickUp
          ? { text: `Ready ${kitchen.ready.length} → tap!`, tone: 'tap' }
          : { text: `Ready ${kitchen.ready.length}`, tone: 'soft' },
      );
    }
    if (kitchen.cooking.length > 0)
      chips.push({ text: `Cooking ${kitchen.cooking.length}`, tone: 'soft' });

    const g = this.g;
    const right = COUNTER_SIZE.w / 2;
    const y0 = COUNTER_SIZE.h / 2 + 26;
    const breathe = 0.5 + 0.5 * Math.sin(timeMs / 450);
    this.chips.forEach((label, i) => {
      const chip = chips[i];
      label.setVisible(!!chip);
      if (!chip) return;
      const y = y0 + i * 30;
      label
        .setText(chip.text)
        .setColor(chip.tone === 'tap' ? S.white : S.ink)
        .setPosition(right - 10, y);
      const cw = label.width + 20;
      g.fillStyle(
        chip.tone === 'tap' ? C.select : C.white,
        chip.tone === 'tap' ? 0.85 + 0.15 * breathe : 0.9,
      );
      g.fillRoundedRect(right - cw, y - 13, cw, 26, 13);
    });
  }
}
