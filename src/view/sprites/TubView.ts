import type Phaser from 'phaser';
import { TUB_SIZE } from '../geometry';
import { C, S, textStyle } from '../palette';
import { EntityView } from './EntityView';
import { drawGlow } from './glow';
import { ART_HEIGHT, art, artSize } from '../art';

/** The dish tub where dirty dishes are dropped. Glows when the server carries some. */
export class TubView extends EntityView {
  private readonly chip: Phaser.GameObjects.Text;
  private readonly hasArt: boolean;

  constructor(scene: Phaser.Scene, pos: { x: number; y: number }) {
    super(scene, pos.x, pos.y, 10);
    const { h } = TUB_SIZE;
    this.addText(0, h / 2 + 18, textStyle(18, S.ink)).setText('Dish tub');
    const key = art(scene, 'dish-tub');
    this.hasArt = key !== null;
    if (key) this.addSprite(key, 0, 8, artSize(scene, key, ART_HEIGHT['dish-tub']).scale);
    this.chip = this.addText(0, -h / 2 - 24, textStyle(18, S.white)).setText('Drop dishes → tap!');
    this.update(false, 0);
  }

  update(actionable: boolean, timeMs: number): void {
    const { w, h } = TUB_SIZE;
    const g = this.g;
    g.clear();
    this.under.clear();
    if (actionable) drawGlow(this.under, w + 28, h + 28, timeMs, 24);

    if (!this.hasArt) this.drawTub(g);

    this.chip.setVisible(actionable);
    if (actionable) {
      const cw = this.chip.width + 20;
      const breathe = 0.5 + 0.5 * Math.sin(timeMs / 450);
      g.fillStyle(C.select, 0.85 + 0.15 * breathe);
      g.fillRoundedRect(-cw / 2, this.chip.y - 13, cw, 26, 13);
    }
  }

  private drawTub(g: Phaser.GameObjects.Graphics): void {
    const { w, h } = TUB_SIZE;
    g.fillStyle(C.tubDark, 1);
    g.fillRoundedRect(-w / 2, -h / 2 + 6, w, h, 18);
    g.fillStyle(C.tub, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 18);
    g.fillStyle(0xd7ecf2, 1);
    g.fillRoundedRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 26, 12);
    // Bubbles.
    g.fillStyle(C.white, 0.9);
    for (const [x, y, r] of [
      [-30, -16, 7],
      [-14, -24, 5],
      [18, -12, 9],
      [34, -24, 5],
      [2, 0, 6],
    ] as const) {
      g.fillCircle(x, y, r);
    }
  }
}
