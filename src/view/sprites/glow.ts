import type Phaser from 'phaser';
import { C } from '../palette';

/**
 * Soft "this needs you" glow behind a target, centred on (cx, cy) (default: the origin). It breathes slowly (about
 * 2.8s per cycle) so it reads as cozy, not as an alarm. Green, like the seat highlight:
 * green always means "tap here".
 */
export function drawGlow(
  g: Phaser.GameObjects.Graphics,
  w: number,
  h: number,
  timeMs: number,
  radius = 26,
  cx = 0,
  cy = 0,
): void {
  const k = 0.5 + 0.5 * Math.sin(timeMs / 450);
  const grow = 4 * k;
  const x0 = cx - w / 2 - grow;
  const y0 = cy - h / 2 - grow;
  g.fillStyle(C.select, 0.1 + 0.12 * k);
  g.fillRoundedRect(x0, y0, w + grow * 2, h + grow * 2, radius);
  g.lineStyle(3, C.select, 0.35 + 0.35 * k);
  g.strokeRoundedRect(x0, y0, w + grow * 2, h + grow * 2, radius);
}
