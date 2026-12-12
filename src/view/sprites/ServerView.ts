import type Phaser from 'phaser';
import type { HandItem, Server } from '../../sim';
import { tableNumber } from '../coach';
import { drawIcon } from '../icons';
import { C, S, drawDishStack, drawPlate, textStyle } from '../palette';
import { EntityView } from './EntityView';

const HAND_X = 36;

/** The server: body, one slot per hand, and a ticket-count badge. */
export class ServerView extends EntityView {
  private readonly ticketText: Phaser.GameObjects.Text;
  private readonly handLabels: Phaser.GameObjects.Text[];

  constructor(scene: Phaser.Scene, start: { x: number; y: number }) {
    super(scene, start.x, start.y, 40);
    this.ticketText = this.addText(30, -34, textStyle(16, S.ink));
    this.handLabels = [
      this.addText(-HAND_X, 24, textStyle(15, S.white)),
      this.addText(HAND_X, 24, textStyle(15, S.white)),
    ];
  }

  update(server: Server, handsCapacity: number, dtMs: number, timeMs: number): void {
    // Smoothly chase the sim position (the sim moves in 50ms steps).
    const k = 1 - Math.exp(-dtMs / 45);
    const nx = this.root.x + (server.pos.x - this.root.x) * k;
    const ny = this.root.y + (server.pos.y - this.root.y) * k;
    const moving = Math.hypot(server.pos.x - nx, server.pos.y - ny) > 1.5;
    this.root.setPosition(nx, ny);

    const g = this.g;
    g.clear();
    const bob = moving ? Math.abs(Math.sin(timeMs / 80)) * -3 : 0;

    g.fillStyle(0x000000, 0.15);
    g.fillEllipse(0, 26, 50, 14);

    // Hand slots.
    for (let i = 0; i < Math.max(2, handsCapacity); i++) {
      const hx = i === 0 ? -HAND_X : HAND_X;
      const item: HandItem | undefined = server.hands[i];
      g.fillStyle(C.white, 0.85);
      g.fillCircle(hx, 6 + bob, 19);
      g.lineStyle(2, C.server, 0.5);
      g.strokeCircle(hx, 6 + bob, 19);
      const label = this.handLabels[i];
      if (item?.kind === 'dish') drawPlate(g, hx, 6 + bob, 14, true);
      else if (item?.kind === 'dirty') drawDishStack(g, hx, 10 + bob, 12);
      if (label) {
        // A tag under each carried item says where it goes: the table number, or the tub.
        const t = item?.kind === 'dish' ? `T${tableNumber(item.tableId)}` : item ? 'Tub' : '';
        label
          .setText(t)
          .setPosition(hx, 34 + bob)
          .setVisible(t !== '');
        if (t) {
          const tw = label.width + 12;
          g.fillStyle(item?.kind === 'dish' ? C.marker : C.tubDark, 1);
          g.fillRoundedRect(hx - tw / 2, 34 + bob - 11, tw, 22, 11);
        }
      }
    }

    // Body.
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

    // Ticket badge (order tickets in the apron pocket).
    const n = server.tickets.length;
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
