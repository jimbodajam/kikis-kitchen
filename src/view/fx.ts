import type Phaser from 'phaser';
import { C, S, textStyle } from './palette';

const FX_DEPTH = 100;

/** Text that drifts up and fades, e.g. "+$12". */
export function floatText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  color: string = S.tip,
  size = 30,
  delay = 0,
): void {
  const t = scene.add
    .text(x, y, text, { ...textStyle(size, color), stroke: S.white, strokeThickness: 6 })
    .setOrigin(0.5)
    .setDepth(FX_DEPTH)
    .setAlpha(0);
  scene.tweens.add({
    targets: t,
    y: y - 70,
    alpha: { from: 1, to: 0 },
    delay,
    duration: 1100,
    ease: 'Cubic.easeOut',
    onComplete: () => t.destroy(),
  });
}

/** A popup that springs in, holds, then floats away, e.g. "Chain ×3!". */
export function popup(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  color: string = S.chain,
): void {
  const t = scene.add
    .text(x, y, text, { ...textStyle(36, color), stroke: S.white, strokeThickness: 8 })
    .setOrigin(0.5)
    .setDepth(FX_DEPTH)
    .setScale(0.2);
  scene.tweens.add({
    targets: t,
    scale: 1,
    duration: 260,
    ease: 'Back.easeOut',
    onComplete: () =>
      scene.tweens.add({
        targets: t,
        y: y - 40,
        alpha: 0,
        delay: 550,
        duration: 450,
        onComplete: () => t.destroy(),
      }),
  });
}

/** A soft puff of smoke, for a party walking out. */
export function puff(scene: Phaser.Scene, x: number, y: number): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const c = scene.add.circle(x, y, 14, C.dirty, 0.8).setDepth(FX_DEPTH);
    scene.tweens.add({
      targets: c,
      x: x + Math.cos(a) * 46,
      y: y + Math.sin(a) * 34 - 12,
      scale: 1.8,
      alpha: 0,
      duration: 650,
      ease: 'Quad.easeOut',
      onComplete: () => c.destroy(),
    });
  }
  floatText(scene, x, y - 20, 'Bye…', S.inkSoft, 22);
}

/** Quick side-to-side shake of an effect container. */
export function shake(scene: Phaser.Scene, target: Phaser.GameObjects.Container): void {
  scene.tweens.killTweensOf(target);
  target.x = 0;
  scene.tweens.add({
    targets: target,
    x: { from: -7, to: 7 },
    duration: 55,
    yoyo: true,
    repeat: 3,
    onComplete: () => (target.x = 0),
  });
}

/** Gentle squash-and-stretch bounce of an effect container. */
export function bounce(scene: Phaser.Scene, target: Phaser.GameObjects.Container): void {
  scene.tweens.killTweensOf(target);
  target.setScale(1);
  target.y = 0;
  scene.tweens.add({
    targets: target,
    scaleX: 1.08,
    scaleY: 0.92,
    y: -6,
    duration: 110,
    yoyo: true,
    repeat: 1,
    ease: 'Sine.easeInOut',
    onComplete: () => {
      target.setScale(1);
      target.y = 0;
    },
  });
}

/** A brief coloured flash over a rectangle (centre x, y). */
export function flash(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number = C.danger,
): void {
  const r = scene.add.rectangle(x, y, w, h, color, 0.35).setDepth(FX_DEPTH - 1);
  scene.tweens.add({ targets: r, alpha: 0, duration: 380, onComplete: () => r.destroy() });
}

/** Expanding ring where the player tapped, so every tap gets feedback. */
export function tapRipple(
  scene: Phaser.Scene,
  x: number,
  y: number,
  color: number = C.marker,
): void {
  const c = scene.add.circle(x, y, 14).setStrokeStyle(3, color, 0.7).setDepth(FX_DEPTH);
  scene.tweens.add({
    targets: c,
    scale: 2.4,
    alpha: 0,
    duration: 380,
    ease: 'Quad.easeOut',
    onComplete: () => c.destroy(),
  });
}

/** A friendly two-line banner that slides in at the top of the room, holds, then leaves. */
export function banner(scene: Phaser.Scene, title: string, sub: string, holdMs = 3200): void {
  const g = scene.add.graphics();
  const w = 720;
  const h = 104;
  g.fillStyle(0x000000, 0.14);
  g.fillRoundedRect(-w / 2 + 3, -h / 2 + 6, w, h, 28);
  g.fillStyle(C.white, 0.98);
  g.fillRoundedRect(-w / 2, -h / 2, w, h, 28);
  g.lineStyle(4, C.gold, 1);
  g.strokeRoundedRect(-w / 2, -h / 2, w, h, 28);
  const t1 = scene.add.text(0, -18, title, textStyle(36, S.title)).setOrigin(0.5);
  const t2 = scene.add.text(0, 24, sub, textStyle(22, S.ink)).setOrigin(0.5);
  const c = scene.add.container(640, -80, [g, t1, t2]).setDepth(FX_DEPTH + 5);
  scene.tweens.add({
    targets: c,
    y: 130,
    duration: 420,
    ease: 'Back.easeOut',
    onComplete: () =>
      scene.tweens.add({
        targets: c,
        y: -80,
        alpha: 0,
        delay: holdMs,
        duration: 380,
        ease: 'Quad.easeIn',
        onComplete: () => c.destroy(),
      }),
  });
}
