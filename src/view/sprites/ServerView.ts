import type Phaser from 'phaser';
import type { HandItem, Server } from '../../sim';
import { tableNumber } from '../coach';
import { drawIcon } from '../icons';
import { C, S, drawDishStack, drawPlate, textStyle } from '../palette';
import { EntityView } from './EntityView';
import { PERSON_H, art } from '../art';

const HAND_X = 36;
/** With art: feet below the server's position, and hands at waist height. */
const FEET_Y = 40;
const ART_HAND_Y = FEET_Y - 0.47 * PERSON_H;
/** Walk frames alternate this often (ms). */
const STEP_MS = 170;

/** The server: body, one slot per hand, and a ticket-count badge. */
export class ServerView extends EntityView {
  private readonly ticketText: Phaser.GameObjects.Text;
  private readonly handLabels: Phaser.GameObjects.Text[];
  private readonly sprite: Phaser.GameObjects.Image | null = null;

  constructor(scene: Phaser.Scene, start: { x: number; y: number }) {
    super(scene, start.x, start.y, 40);
    const key = art(scene, 'hero-idle');
    if (key) {
      this.sprite = this.addSprite(key, 0, FEET_Y, 1, 1);
      this.sprite.setScale(PERSON_H / this.sprite.frame.height);
    }
    this.ticketText = this.addText(30, -34, textStyle(16, S.ink));
    this.handLabels = [
      this.addText(-HAND_X, 24, textStyle(15, S.white)),
      this.addText(HAND_X, 24, textStyle(15, S.white)),
    ];
  }

  private tickets = 0;
  /** A pose shown briefly after an action (e.g. writing an order), until this view time. */
  private flash: { id: string; untilMs: number } | null = null;

  /** Show a pose (if its sprite exists) for a moment, e.g. the notepad after taking an order. */
  showPose(id: string, ms: number, nowMs: number): void {
    if (art(this.scene, id)) this.flash = { id, untilMs: nowMs + ms };
  }

  /** Pick the pose sprite for what she's doing, falling back to the idle sprite. */
  private pose(server: Server, moving: boolean, timeMs: number): string | null {
    const has = (id: string) => art(this.scene, id);
    if (this.flash && timeMs < this.flash.untilMs && !moving) return has(this.flash.id);
    this.flash = null;
    const holding = server.hands[0]?.kind ?? server.hands[1]?.kind;
    if (holding === 'dish' && has('hero-carry')) return has('hero-carry');
    if (holding === 'dirty' && has('hero-dishes')) return has('hero-dishes');
    if (moving && has('hero-walk-1') && has('hero-walk-2')) {
      return has(Math.floor(timeMs / STEP_MS) % 2 ? 'hero-walk-2' : 'hero-walk-1');
    }
    return has('hero-idle');
  }

  update(server: Server, handsCapacity: number, dtMs: number, timeMs: number): void {
    this.tickets = server.tickets.length;
    // Smoothly chase the sim position (the sim moves in 50ms steps).
    const k = 1 - Math.exp(-dtMs / 45);
    const nx = this.root.x + (server.pos.x - this.root.x) * k;
    const ny = this.root.y + (server.pos.y - this.root.y) * k;
    const moving = Math.hypot(server.pos.x - nx, server.pos.y - ny) > 1.5;
    this.root.setPosition(nx, ny);

    const g = this.g;
    g.clear();
    const bob = moving ? Math.abs(Math.sin(timeMs / 80)) * -3 : 0;

    this.under.clear();
    this.under.fillStyle(0x000000, 0.15);
    this.under.fillEllipse(
      0,
      this.sprite ? FEET_Y : 26,
      this.sprite ? 40 : 50,
      this.sprite ? 11 : 14,
    );
    if (this.sprite) {
      const key = this.pose(server, moving, timeMs);
      if (key && this.sprite.texture.key !== key) {
        this.sprite.setTexture(key);
        // Every pose is drawn at the same person height.
        this.sprite.setScale(PERSON_H / this.sprite.frame.height);
      }
      // Face the way she walks (the art faces the viewer, so this is a subtle flip).
      if (moving) this.sprite.setFlipX(server.pos.x < nx);
    }
    this.sprite?.setY(FEET_Y + bob);
    // Lean slightly into the walk.
    this.sprite?.setRotation(moving ? Math.sign(server.pos.x - nx) * 0.05 : 0);

    // Hand slots (at waist height when drawn with art).
    const hy = (this.sprite ? ART_HAND_Y : 6) + bob;
    for (let i = 0; i < Math.max(2, handsCapacity); i++) {
      const hx = i === 0 ? -HAND_X : HAND_X;
      const item: HandItem | undefined = server.hands[i];
      g.fillStyle(C.white, 0.85);
      const hr = this.sprite ? 14 : 19;
      g.fillCircle(hx, hy, hr);
      g.lineStyle(2, C.server, 0.5);
      g.strokeCircle(hx, hy, hr);
      const label = this.handLabels[i];
      if (item?.kind === 'dish') drawPlate(g, hx, hy, hr - 4, true);
      else if (item?.kind === 'dirty') drawDishStack(g, hx, hy + 4, this.sprite ? 10 : 12);
      if (label) {
        // A tag under each carried item says where it goes: the table number, or the tub.
        const t = item?.kind === 'dish' ? `T${tableNumber(item.tableId)}` : item ? 'Tub' : '';
        label
          .setText(t)
          .setPosition(hx, hy + 28)
          .setVisible(t !== '');
        if (t) {
          const tw = label.width + 12;
          g.fillStyle(item?.kind === 'dish' ? C.marker : C.tubDark, 1);
          g.fillRoundedRect(hx - tw / 2, hy + 17, tw, 22, 11);
        }
      }
    }

    if (!this.sprite) this.drawBody(g, bob);
    this.drawTickets(g, bob);
  }

  private drawBody(g: Phaser.GameObjects.Graphics, bob: number): void {
    g.fillStyle(C.server, 1);
    g.fillCircle(0, bob, 26);
    g.fillStyle(C.apron, 1);
    g.fillRoundedRect(-14, bob - 2, 28, 24, 8);
    g.fillStyle(C.white, 1);
    g.fillCircle(-8, bob - 10, 3.2);
    g.fillCircle(8, bob - 10, 3.2);
    g.fillStyle(C.ink, 1);
    g.fillCircle(-8, bob - 10, 1.8);
    g.fillCircle(8, bob - 10, 1.8);
    g.fillStyle(C.heart, 0.6);
    g.fillCircle(-14, bob - 3, 3.5);
    g.fillCircle(14, bob - 3, 3.5);
  }

  private drawTickets(g: Phaser.GameObjects.Graphics, bob: number): void {
    const n = this.tickets;
    this.ticketText.setVisible(n > 0);
    if (n > 0) {
      // Order tickets in the apron pocket: the same yellow ticket as the "Order!" bubble.
      g.fillStyle(C.white, 0.95);
      g.fillRoundedRect(14, -52 + bob, 52, 30, 12);
      g.lineStyle(2, C.gold, 1);
      g.strokeRoundedRect(14, -52 + bob, 52, 30, 12);
      drawIcon(g, 'order', 28, -37 + bob, 10);
      this.ticketText.setText(`×${n}`).setPosition(52, -37 + bob);
    }
  }
}
