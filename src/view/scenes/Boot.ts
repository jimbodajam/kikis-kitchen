import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../../config';

/** M0 placeholder: proves Phaser boots, scales and receives pointer input. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;

    this.add
      .text(cx, cy - 40, "Kiki's Kitchen", {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '72px',
        color: '#7a3e5c',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const hint = this.add
      .text(cx, cy + 40, 'click anywhere', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '28px',
        color: '#b0778f',
      })
      .setOrigin(0.5);

    this.tweens.add({ targets: hint, alpha: 0.3, duration: 900, yoyo: true, repeat: -1 });

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const dot = this.add.circle(p.worldX, p.worldY, 18, 0xf4a6b8);
      this.tweens.add({
        targets: dot,
        scale: 2.2,
        alpha: 0,
        duration: 450,
        ease: 'Quad.easeOut',
        onComplete: () => dot.destroy(),
      });
    });
  }
}
