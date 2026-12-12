import Phaser from 'phaser';
import type { ShiftStats } from '../../sim';
import { parseLaunchOptions, randomSeed } from '../launchOptions';
import { C, S, drawHeart, textStyle } from '../palette';
import type { ShiftData } from './Shift';

export interface SummaryData {
  tips: number;
  goal: number;
  stats: ShiftStats;
  seed: number;
}

/** End-of-shift results and a Play again button. */
export class SummaryScene extends Phaser.Scene {
  constructor() {
    super('Summary');
  }

  create(data: SummaryData): void {
    const cx = 640;
    const g = this.add.graphics();
    g.fillStyle(C.floor, 1);
    g.fillRect(0, 0, 1280, 720);
    g.fillStyle(C.wallDark, 0.35);
    g.fillRoundedRect(cx - 330, 74, 660, 580, 36);
    g.fillStyle(C.white, 1);
    g.fillRoundedRect(cx - 330, 66, 660, 580, 36);

    const reached = data.tips >= data.goal;
    const ratio = data.tips / Math.max(1, data.goal);
    const headline = reached
      ? 'Goal reached, lovely work!'
      : ratio >= 0.75
        ? 'So close! Try again?'
        : ratio >= 0.4
          ? 'Good shift! You’re getting the hang of it.'
          : 'Every chef starts somewhere. Another go?';
    this.add.text(cx, 130, 'Shift over!', textStyle(56, S.title)).setOrigin(0.5);
    this.add.text(cx, 196, headline, textStyle(26, reached ? S.tip : S.inkSoft)).setOrigin(0.5);
    drawHeart(g, cx - 250, 130, 18, C.heart);
    drawHeart(g, cx + 250, 130, 18, C.heart);

    // Tips vs goal bar.
    const frac = Math.max(0, Math.min(1, data.tips / Math.max(1, data.goal)));
    g.fillStyle(C.floorLine, 1);
    g.fillRoundedRect(cx - 240, 250, 480, 30, 15);
    g.fillStyle(reached ? C.gold : 0x5fb38a, 1);
    if (frac > 0) g.fillRoundedRect(cx - 240, 250, Math.max(30, 480 * frac), 30, 15);
    this.add
      .text(cx, 312, `Tips $${data.tips}  /  goal $${data.goal}`, textStyle(30, S.tip))
      .setOrigin(0.5);

    const rows: [string, string][] = [
      ['Parties served', String(data.stats.partiesServed)],
      ['Walkouts', String(data.stats.walkouts)],
      ['Best chain', data.stats.bestChain >= 2 ? `×${data.stats.bestChain}` : '–'],
    ];
    rows.forEach(([label, value], i) => {
      const y = 372 + i * 46;
      this.add.text(cx - 200, y, label, textStyle(26, S.ink, false)).setOrigin(0, 0.5);
      this.add.text(cx + 200, y, value, textStyle(26, S.ink)).setOrigin(1, 0.5);
    });

    // Play again (big, tap-friendly).
    const by = 576;
    const btn = this.add.container(cx, by);
    const bg = this.add.graphics();
    bg.fillStyle(0x000000, 0.15);
    bg.fillRoundedRect(-150, -32, 300, 72, 24);
    bg.fillStyle(C.marker, 1);
    bg.fillRoundedRect(-150, -36, 300, 72, 24);
    btn.add([bg, this.add.text(0, 0, 'Play again', textStyle(30, S.white)).setOrigin(0.5)]);
    btn.setSize(300, 72).setInteractive({ useHandCursor: true });
    btn.once('pointerdown', () => {
      const opts = parseLaunchOptions(window.location.search, import.meta.env.DEV);
      this.scene.start('Shift', { seed: opts.seed ?? randomSeed() } satisfies ShiftData);
    });
    this.tweens.add({
      targets: btn,
      scale: 1.04,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }
}
