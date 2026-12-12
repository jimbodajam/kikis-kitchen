import type Phaser from 'phaser';

/** Warm, cozy greybox palette. Numbers for Graphics, strings for Text. */
export const C = {
  bg: 0xfdf1e4,
  floor: 0xf6e3cc,
  floorLine: 0xecd3b6,
  wall: 0xe9c9a8,
  wallDark: 0xc99a74,
  ink: 0x5a3a4a,
  inkSoft: 0x9a7484,
  white: 0xfffaf3,
  wood: 0xd9a46c,
  woodDark: 0xa8723f,
  woodLight: 0xe8c193,
  chair: 0xc48a58,
  regular: 0xf0a868,
  regularDark: 0xc87a3c,
  hurried: 0xd6587e,
  hurriedDark: 0xa83a5c,
  heart: 0xe8506e,
  heartEmpty: 0xf2cdd2,
  select: 0x5fb38a,
  current: 0xffc93c,
  marker: 0x7a3e5c,
  plate: 0xfffdf8,
  food: 0xf08a3c,
  foodGreen: 0x8cc06a,
  dirty: 0xb7aaa4,
  dirtyDark: 0x8c7c76,
  server: 0x7a3e5c,
  apron: 0xfff3e0,
  ticket: 0xfff1a8,
  tub: 0x9cc3cf,
  tubDark: 0x6a97a6,
  counter: 0xc9b8a8,
  counterTop: 0xe6dcd2,
  danger: 0xe8505b,
  hud: 0x5a3a4a,
  gold: 0xf2b134,
} as const;

export const S = {
  ink: '#5a3a4a',
  inkSoft: '#9a7484',
  white: '#fffaf3',
  tip: '#2e8b57',
  chain: '#d65a2e',
  danger: '#c8323c',
  title: '#7a3e5c',
} as const;

export const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';

export function textStyle(
  size: number,
  color: string = S.ink,
  bold = true,
): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: FONT,
    fontSize: `${size}px`,
    color,
    fontStyle: bold ? 'bold' : 'normal',
    // Crisp text when FIT scaling enlarges the canvas.
    resolution: Math.min(3, Math.max(2, globalThis.devicePixelRatio || 1)),
  };
}

/** A small heart centred at (x, y), r ~= half its width. */
export function drawHeart(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  color: number,
  alpha = 1,
): void {
  g.fillStyle(color, alpha);
  g.fillCircle(x - r / 2, y - r / 4, r / 2);
  g.fillCircle(x + r / 2, y - r / 4, r / 2);
  g.fillTriangle(x - r, y - r / 8, x + r, y - r / 8, x, y + r * 0.9);
}

/** Row of heart pips; each one shrinks inside its outline as patience drains. */
export function drawHearts(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  hearts: number,
  max: number,
  r = 7,
): void {
  const gap = r * 2.5;
  const x0 = cx - ((max - 1) * gap) / 2;
  const w = (max - 1) * gap + r * 3;
  g.fillStyle(C.white, 0.9);
  g.fillRoundedRect(cx - w / 2, cy - r * 1.3, w, r * 2.6, r * 1.3);
  for (let i = 0; i < max; i++) {
    const frac = Math.max(0, Math.min(1, hearts - i));
    drawHeart(g, x0 + i * gap, cy, r, C.heartEmpty);
    if (frac > 0.05) drawHeart(g, x0 + i * gap, cy, r * (0.35 + 0.65 * frac), C.heart);
  }
}

/** A plate seen from above, optionally with food on it. */
export function drawPlate(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  food: boolean,
): void {
  g.fillStyle(C.dirtyDark, 0.25);
  g.fillEllipse(x, y + 2, r * 2.1, r * 1.5);
  g.fillStyle(C.plate, 1);
  g.fillEllipse(x, y, r * 2, r * 1.4);
  g.lineStyle(1.5, C.dirty, 1);
  g.strokeEllipse(x, y, r * 1.3, r * 0.9);
  if (food) {
    g.fillStyle(C.food, 1);
    g.fillEllipse(x - r * 0.15, y - r * 0.05, r * 0.9, r * 0.6);
    g.fillStyle(C.foodGreen, 1);
    g.fillCircle(x + r * 0.4, y - r * 0.1, r * 0.22);
  }
}

/** A stack of dirty plates. */
export function drawDishStack(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
): void {
  for (let i = 0; i < 3; i++) {
    const yy = y - i * r * 0.32;
    g.fillStyle(i % 2 ? C.dirty : C.plate, 1);
    g.fillEllipse(x, yy, r * 2, r * 0.8);
    g.lineStyle(1.5, C.dirtyDark, 1);
    g.strokeEllipse(x, yy, r * 2, r * 0.8);
  }
  g.fillStyle(C.dirtyDark, 0.8);
  g.fillCircle(x - r * 0.3, y - r * 0.7, r * 0.12);
  g.fillCircle(x + r * 0.35, y - r * 0.6, r * 0.09);
}
