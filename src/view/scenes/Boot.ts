import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../../config';
import { queueArt } from '../art';
import { parseLaunchOptions, randomSeed } from '../launchOptions';
import { C, S, textStyle } from '../palette';
import { Prefs } from '../prefs';
import type { ShiftData } from './Shift';
import type { SummaryData } from './Summary';

/** Title screen. Tap anywhere to start a shift. Dev URL flags can skip straight ahead. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    queueArt(this);
  }

  create(): void {
    const opts = parseLaunchOptions(window.location.search, import.meta.env.DEV);
    if (opts.fixture) {
      this.scene.start('Shift', {
        seed: 1,
        fixture: opts.fixture,
        demoFx: opts.demoFx,
      } satisfies ShiftData);
      return;
    }
    if (opts.scene === 'shift') {
      this.scene.start('Shift', { seed: opts.seed ?? randomSeed() } satisfies ShiftData);
      return;
    }
    if (opts.scene === 'summary') {
      this.scene.start('Summary', {
        tips: 134,
        goal: 120,
        stats: { partiesServed: 14, walkouts: 2, bestChain: 4 },
        seed: opts.seed ?? 1,
      } satisfies SummaryData);
      return;
    }

    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const g = this.add.graphics();
    g.fillStyle(C.floor, 1);
    g.fillRoundedRect(cx - 360, cy - 150, 720, 300, 40);
    g.lineStyle(4, C.floorLine, 1);
    g.strokeRoundedRect(cx - 360, cy - 150, 720, 300, 40);

    this.add.text(cx, cy - 50, "Kiki's Kitchen", textStyle(76, S.title)).setOrigin(0.5);
    const hint = this.add
      .text(cx, cy + 50, 'tap to start your shift', textStyle(30, S.inkSoft))
      .setOrigin(0.5);
    this.tweens.add({ targets: hint, alpha: 0.35, duration: 900, yoyo: true, repeat: -1 });

    this.input.once('pointerdown', () => {
      // The How to play card greets a first-time player before the clock starts.
      this.scene.start('Shift', {
        seed: opts.seed ?? randomSeed(),
        intro: new Prefs().firstShift,
      } satisfies ShiftData);
    });
  }
}
