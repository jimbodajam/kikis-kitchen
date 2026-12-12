import type Phaser from 'phaser';
import type { GameState } from '../sim';
import { HUD_BUTTONS, type Rect } from './geometry';
import { C, S, textStyle } from './palette';

function fmtTime(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Top bar (time, tips vs goal, chain) plus the pause and clear-queue buttons. Taps on the
 * buttons are handled by the InputMapper via HUD_BUTTONS, so this only draws.
 */
export class Hud {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly time: Phaser.GameObjects.Text;
  private readonly tips: Phaser.GameObjects.Text;
  private readonly chain: Phaser.GameObjects.Text;
  private readonly pauseLabel: Phaser.GameObjects.Text;
  private readonly clearLabel: Phaser.GameObjects.Text;
  private readonly hintsLabel: Phaser.GameObjects.Text;
  private readonly pausedBanner: Phaser.GameObjects.Text;
  private lastChain = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const depth = 80;
    this.g = scene.add.graphics().setDepth(depth);
    const t = (x: number, y: number, size: number, color: string = S.ink) =>
      scene.add
        .text(x, y, '', textStyle(size, color))
        .setOrigin(0.5)
        .setDepth(depth + 1);
    this.time = t(110, 30, 28);
    this.tips = t(470, 30, 24, S.tip);
    this.chain = t(850, 30, 24, S.chain);
    this.pauseLabel = t(HUD_BUTTONS.pause.x, HUD_BUTTONS.pause.y, 24, S.white);
    this.clearLabel = t(HUD_BUTTONS.clearQueue.x, HUD_BUTTONS.clearQueue.y, 20, S.white);
    this.clearLabel.setText('Clear queue');
    t(HUD_BUTTONS.help.x, HUD_BUTTONS.help.y, 28, S.white).setText('?');
    this.hintsLabel = t(HUD_BUTTONS.hints.x, HUD_BUTTONS.hints.y, 20, S.white);
    this.pausedBanner = scene.add
      .text(640, 360, 'Paused\ntap ▶ to resume', {
        ...textStyle(44, S.title),
        align: 'center',
        stroke: S.white,
        strokeThickness: 10,
      })
      .setOrigin(0.5)
      .setDepth(depth + 2)
      .setVisible(false);
  }

  /** Centre of the chain readout, for effects. */
  get chainPos(): { x: number; y: number } {
    return { x: this.chain.x, y: this.chain.y };
  }

  get tipsPos(): { x: number; y: number } {
    return { x: this.tips.x, y: this.tips.y };
  }

  update(state: GameState, paused: boolean, hintsOn: boolean): void {
    const g = this.g;
    g.clear();
    const b = state.balance;

    // Bar.
    g.fillStyle(C.hud, 0.12);
    g.fillRoundedRect(12, 6, 958, 52, 18);
    g.fillStyle(C.white, 0.92);
    g.fillRoundedRect(12, 4, 958, 50, 18);

    // Time, with a little clock ring.
    const remaining = b.shiftLengthMs - state.timeMs;
    const frac = Math.max(0, Math.min(1, remaining / b.shiftLengthMs));
    g.lineStyle(5, C.floorLine, 1);
    g.strokeCircle(44, 29, 15);
    g.lineStyle(5, remaining < 30_000 ? C.danger : C.marker, 1);
    g.beginPath();
    g.arc(44, 29, 15, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2, false);
    g.strokePath();
    if (state.phase === 'closing') {
      // Overtime: the door is shut and the clock has done its job.
      this.time.setText('Closing').setColor(S.chain).setFontSize(24).setX(118);
    } else {
      this.time
        .setText(fmtTime(remaining))
        .setColor(remaining < 30_000 ? S.danger : S.ink)
        .setFontSize(28)
        .setX(110);
    }

    // Tips vs goal progress bar.
    const goalFrac = Math.max(0, Math.min(1, state.tips / b.tipsGoal));
    const bx = 600;
    const bw = 150;
    g.fillStyle(C.floorLine, 1);
    g.fillRoundedRect(bx, 20, bw, 18, 9);
    g.fillStyle(goalFrac >= 1 ? C.gold : 0x5fb38a, 1);
    if (goalFrac > 0) g.fillRoundedRect(bx, 20, Math.max(18, bw * goalFrac), 18, 9);
    this.tips.setText(`Tips $${state.tips}  /  goal $${b.tipsGoal}`).setPosition(400, 30);

    // Chain.
    const count = state.chain.count;
    this.chain.setVisible(count >= 2).setText(`Chain ×${count}`);
    if (count >= 2) {
      g.fillStyle(0xffe2c8, 1);
      g.fillRoundedRect(this.chain.x - 80, 12, 160, 36, 18);
    }
    if (count > this.lastChain && count >= 2) {
      this.scene.tweens.add({
        targets: this.chain,
        scale: { from: 1.4, to: 1 },
        duration: 260,
        ease: 'Back.easeOut',
      });
    }
    this.lastChain = count;

    this.drawButton(HUD_BUTTONS.pause, paused ? C.select : C.marker);
    this.pauseLabel.setText(paused ? '▶' : '❚❚');
    const hasQueue = state.server.queue.length > 0;
    this.drawButton(HUD_BUTTONS.clearQueue, C.marker, hasQueue ? 1 : 0.45);
    this.clearLabel.setAlpha(hasQueue ? 1 : 0.7);
    this.drawButton(HUD_BUTTONS.help, C.marker);
    this.drawButton(HUD_BUTTONS.hints, hintsOn ? C.select : C.inkSoft);
    this.hintsLabel.setText(hintsOn ? 'Hints on' : 'Hints off');
    this.pausedBanner.setVisible(paused);
  }

  private drawButton(r: Rect, color: number, alpha = 1): void {
    const g = this.g;
    g.fillStyle(0x000000, 0.15 * alpha);
    g.fillRoundedRect(r.x - r.w / 2, r.y - r.h / 2 + 4, r.w, r.h, 16);
    g.fillStyle(color, alpha);
    g.fillRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 16);
  }
}
