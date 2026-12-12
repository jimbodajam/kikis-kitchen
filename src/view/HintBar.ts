import type Phaser from 'phaser';
import type { Hint } from './coach';
import { C, S, textStyle } from './palette';

/** Where the bar sits: bottom left, between the door and the Clear queue button. */
const X = 480;
const Y = 688;
const MAX_W = 600;
const H = 44;

/**
 * The coaching line at the bottom: one short sentence about what to do next. Fades in and
 * out instead of popping, and gives a small nudge when the advice changes.
 */
export class HintBar {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly text: Phaser.GameObjects.Text;
  private readonly root: Phaser.GameObjects.Container;
  private key: string | null = null;
  private alpha = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.g = scene.add.graphics();
    this.text = scene.add.text(0, 0, '', textStyle(22, S.ink)).setOrigin(0.5);
    this.root = scene.add.container(X, Y, [this.g, this.text]).setDepth(85).setAlpha(0);
  }

  /** Call every frame with the hint to show (null hides the bar). */
  update(hint: Hint | null, dtMs: number): void {
    const target = hint ? 1 : 0;
    const step = dtMs / 220;
    this.alpha =
      target > this.alpha ? Math.min(1, this.alpha + step) : Math.max(0, this.alpha - step);
    this.root.setAlpha(this.alpha);
    if (!hint) return;

    if (hint.key !== this.key || this.text.text !== hint.text) {
      const changed = this.key !== null && hint.key !== this.key;
      this.key = hint.key;
      this.text.setText(hint.text).setScale(1);
      // Long hints shrink a little rather than spill out of the bar.
      this.text.setScale(Math.min(1, (MAX_W - 72) / this.text.width));
      this.text.setColor(hint.kind === 'do' ? S.ink : S.inkSoft);
      this.redraw(hint);
      if (changed) {
        this.scene.tweens.killTweensOf(this.root);
        this.root.setScale(1);
        this.scene.tweens.add({
          targets: this.root,
          scale: { from: 1.06, to: 1 },
          duration: 260,
          ease: 'Back.easeOut',
        });
      }
    }
  }

  private redraw(hint: Hint): void {
    const g = this.g;
    g.clear();
    const w = Math.min(MAX_W, this.text.displayWidth + 72);
    const doing = hint.kind === 'do';
    g.fillStyle(0x000000, 0.12);
    g.fillRoundedRect(-w / 2 + 2, -H / 2 + 4, w, H, H / 2);
    g.fillStyle(C.white, 0.96);
    g.fillRoundedRect(-w / 2, -H / 2, w, H, H / 2);
    g.lineStyle(3, doing ? C.select : C.floorLine, 1);
    g.strokeRoundedRect(-w / 2, -H / 2, w, H, H / 2);
    // A little lightbulb-ish dot on the left: green when there is something to tap.
    const bx = -w / 2 + 24;
    g.fillStyle(doing ? C.select : C.floorLine, 1);
    g.fillCircle(bx, 0, 10);
    g.fillStyle(C.white, 1);
    g.fillCircle(bx, -2, 4);
    g.fillRect(bx - 2, 1, 4, 5);
    this.text.setX(12);
  }
}
