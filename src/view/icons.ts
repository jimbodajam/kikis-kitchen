import type Phaser from 'phaser';
import type { PartyStatus } from '../sim';
import { C, S, drawDishStack, drawPlate } from './palette';

/**
 * Small greybox icons shared by the status bubbles, the hands, and the How to play card, so
 * the card teaches exactly the pictures the player will see in the room.
 */
export type IconId = 'menu' | 'order' | 'plate' | 'food' | 'coin' | 'dishes' | 'guest';

/** Draw an icon centred at (x, y), about 2r wide. */
export function drawIcon(
  g: Phaser.GameObjects.Graphics,
  id: IconId,
  x: number,
  y: number,
  r = 12,
): void {
  switch (id) {
    case 'menu': {
      // An open menu card: two pages with text lines.
      g.fillStyle(C.marker, 1);
      g.fillRoundedRect(x - r, y - r * 0.8, r * 2, r * 1.6, 3);
      g.fillStyle(C.white, 1);
      g.fillRect(x - r + 2, y - r * 0.8 + 2, r - 3, r * 1.6 - 4);
      g.fillRect(x + 1, y - r * 0.8 + 2, r - 3, r * 1.6 - 4);
      g.lineStyle(1.5, C.inkSoft, 0.8);
      for (let i = 0; i < 3; i++) {
        const yy = y - r * 0.4 + i * r * 0.38;
        g.lineBetween(x - r + 4, yy, x - 3, yy);
        g.lineBetween(x + 3, yy, x + r - 4, yy);
      }
      return;
    }
    case 'order': {
      // An order ticket (same yellow as the tickets in the server's pocket) and a pencil.
      g.fillStyle(C.ticket, 1);
      g.fillRoundedRect(x - r * 0.8, y - r, r * 1.6, r * 2, 3);
      g.lineStyle(1.5, C.gold, 1);
      g.strokeRoundedRect(x - r * 0.8, y - r, r * 1.6, r * 2, 3);
      g.lineStyle(1.5, C.inkSoft, 0.9);
      for (let i = 0; i < 3; i++) {
        const yy = y - r * 0.5 + i * r * 0.45;
        g.lineBetween(x - r * 0.5, yy, x + r * 0.45, yy);
      }
      g.lineStyle(3, C.chair, 1);
      g.lineBetween(x + r * 0.4, y + r * 0.9, x + r * 1.1, y - r * 0.2);
      return;
    }
    case 'plate':
      drawPlate(g, x, y, r, false);
      g.lineStyle(2, C.inkSoft, 1);
      g.lineBetween(x - r * 1.35, y - r * 0.7, x - r * 1.35, y + r * 0.7);
      g.lineBetween(x + r * 1.35, y - r * 0.7, x + r * 1.35, y + r * 0.7);
      return;
    case 'food':
      drawPlate(g, x, y, r, true);
      return;
    case 'coin':
      g.fillStyle(C.woodDark, 1);
      g.fillCircle(x, y + 1.5, r * 0.85);
      g.fillStyle(C.gold, 1);
      g.fillCircle(x, y, r * 0.85);
      g.lineStyle(2, 0xd08f1c, 1);
      g.strokeCircle(x, y, r * 0.55);
      g.fillStyle(C.white, 0.7);
      g.fillCircle(x - r * 0.3, y - r * 0.3, r * 0.16);
      return;
    case 'dishes':
      drawDishStack(g, x, y + r * 0.35, r * 0.85);
      return;
    case 'guest':
      g.fillStyle(C.regular, 1);
      g.fillCircle(x, y, r * 0.9);
      g.lineStyle(2, C.regularDark, 1);
      g.strokeCircle(x, y, r * 0.9);
      g.fillStyle(C.ink, 1);
      g.fillCircle(x - r * 0.32, y - r * 0.18, 1.8);
      g.fillCircle(x + r * 0.32, y - r * 0.18, 1.8);
      return;
  }
}

/**
 * 'tap' bubbles ask for the player (gold edge, gentle breathing); 'wait' bubbles just say
 * what the guests are up to (soft and still).
 */
export type BubbleTone = 'tap' | 'wait';

export interface BubbleSpec {
  text: string;
  icon: IconId;
  tone: BubbleTone;
  color: string;
}

/**
 * What a seated party's bubble says. `canServe`: the server holds this table's dish, so
 * the food bubble becomes a call to action.
 */
export function partyBubble(status: PartyStatus, canServe = false): BubbleSpec | null {
  switch (status) {
    case 'reading':
      return { text: 'Menu…', icon: 'menu', tone: 'wait', color: S.inkSoft };
    case 'readyToOrder':
      return { text: 'Order!', icon: 'order', tone: 'tap', color: S.chain };
    case 'waitingForFood':
      return canServe
        ? { text: 'Food!', icon: 'plate', tone: 'tap', color: S.chain }
        : { text: 'Food?', icon: 'plate', tone: 'wait', color: S.ink };
    case 'eating':
      return { text: 'Yum…', icon: 'food', tone: 'wait', color: S.inkSoft };
    case 'readyToPay':
      return { text: 'Pay $', icon: 'coin', tone: 'tap', color: S.tip };
    default:
      return null;
  }
}

/** Bubble over a dirty table. Calls for a tap only if a hand is free to take the dishes. */
export function dirtyBubble(canClear: boolean): BubbleSpec {
  return {
    text: 'Clear me',
    icon: 'dishes',
    tone: canClear ? 'tap' : 'wait',
    color: canClear ? S.chain : S.inkSoft,
  };
}

export const BUBBLE_H = 44;
const PAD = 10;
const ICON_W = 30;

/**
 * Draw a speech bubble. `at` is its left edge (x) and vertical centre (y); the tail points
 * down-left from there. `label` is a Text the
 * caller owns (same container as `g`); it is positioned and shown here.
 * Returns the bubble's width.
 */
export function drawBubble(
  g: Phaser.GameObjects.Graphics,
  label: Phaser.GameObjects.Text,
  at: { x: number; y: number },
  spec: BubbleSpec,
  timeMs: number,
): number {
  label.setText(spec.text).setColor(spec.color).setVisible(true).setOrigin(0, 0.5);
  const tap = spec.tone === 'tap';
  // Calm breathing (about 1.6s per cycle), not flashing.
  const k = tap ? 1 + 0.045 * Math.sin(timeMs / 255) : 1;
  const w = (PAD + ICON_W + 6 + label.width + PAD) * k;
  const h = BUBBLE_H * k;
  const x0 = at.x;
  const y0 = at.y - h / 2;
  g.fillStyle(0x000000, 0.1);
  g.fillRoundedRect(x0 + 2, y0 + 3, w, h, 16);
  g.fillStyle(tap ? C.white : 0xfbf3ea, 1);
  g.fillTriangle(x0 + 16, y0 + h - 4, x0 + 30, y0 + h - 4, x0 + 8, y0 + h + 12);
  g.fillRoundedRect(x0, y0, w, h, 16);
  g.lineStyle(tap ? 3 : 2, tap ? C.current : C.floorLine, 1);
  g.strokeRoundedRect(x0, y0, w, h, 16);
  drawIcon(g, spec.icon, x0 + PAD * k + ICON_W / 2, at.y, 11);
  label.setPosition(x0 + (PAD + ICON_W + 6) * k, at.y).setScale(k);
  return w;
}
