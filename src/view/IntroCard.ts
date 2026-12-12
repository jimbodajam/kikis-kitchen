import type Phaser from 'phaser';
import { drawBubble, drawIcon, partyBubble, dirtyBubble, type BubbleSpec } from './icons';
import { C, S, textStyle } from './palette';
import { drawGlow } from './sprites/glow';

const CX = 640;
const CY = 372;
const W = 980;
const H = 560;
const LEFT = CX - W / 2;
const TOP = CY - H / 2;
const ROW_Y0 = TOP + 132;
const ROW_GAP = 86;
const ICON_X = LEFT + 62;
const TEXT_X = LEFT + 450;

type Mini = (g: Phaser.GameObjects.Graphics, x: number, y: number) => void;

const miniTable: Mini = (g, x, y) => {
  g.fillStyle(C.chair, 1);
  g.fillRoundedRect(x - 34, y - 9, 16, 18, 5);
  g.fillRoundedRect(x + 18, y - 9, 16, 18, 5);
  g.fillStyle(C.woodDark, 1);
  g.fillRoundedRect(x - 22, y - 15, 44, 32, 8);
  g.fillStyle(C.wood, 1);
  g.fillRoundedRect(x - 22, y - 17, 44, 30, 8);
};

const miniKitchen: Mini = (g, x, y) => {
  g.fillStyle(C.counter, 1);
  g.fillRoundedRect(x - 30, y - 20, 60, 40, 8);
  g.fillStyle(0x6e5a5e, 1);
  g.fillRoundedRect(x - 25, y - 16, 50, 16, 5);
  g.fillStyle(0x4a3c40, 1);
  g.fillCircle(x - 11, y - 8, 6);
  g.fillCircle(x + 11, y - 8, 6);
  drawIcon(g, 'food', x, y + 9, 8);
};

const miniTub: Mini = (g, x, y) => {
  g.fillStyle(C.tubDark, 1);
  g.fillRoundedRect(x - 26, y - 16, 52, 36, 10);
  g.fillStyle(C.tub, 1);
  g.fillRoundedRect(x - 26, y - 19, 52, 36, 10);
  g.fillStyle(C.white, 0.9);
  g.fillCircle(x - 8, y - 6, 4);
  g.fillCircle(x + 9, y - 2, 5);
};

const arrow: Mini = (g, x, y) => {
  g.fillStyle(C.inkSoft, 0.8);
  g.fillTriangle(x - 6, y - 8, x - 6, y + 8, x + 7, y);
};

/** One step: a little picture strip (bubbles and minis, left to right) and its words. */
interface Step {
  parts: (Mini | BubbleSpec)[];
  text: string;
}

const STEPS: Step[] = [
  {
    parts: [
      (g, x, y) => {
        drawIcon(g, 'guest', x + 4, y - 6, 12);
        drawIcon(g, 'guest', x + 22, y + 6, 12);
      },
      arrow,
      miniTable,
    ],
    text: 'Guests wait by the door.\nTap a table to seat them.',
  },
  {
    parts: [partyBubble('readyToOrder')!, arrow, miniKitchen],
    text: 'Order! means tap the table.\nThen tap the Kitchen to cook it.',
  },
  {
    parts: [miniKitchen, arrow, partyBubble('waitingForFood')!],
    text: 'When food is ready, tap the Kitchen,\nthen the table that wants it.',
  },
  {
    parts: [partyBubble('readyToPay')!, dirtyBubble(true), arrow, miniTub],
    text: 'Tap Pay $ for your tip. Clear me, then\ntap the tub to drop the dishes.',
  },
];

/**
 * The "How to play" card: shown before the first shift starts, and again from the HUD "?"
 * button (the scene pauses while it is open). Any tap closes it; the scene routes that tap
 * here through InputMapper.capture.
 */
export class IntroCard {
  private readonly root: Phaser.GameObjects.Container;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly footer: Phaser.GameObjects.Text;
  private open = false;

  constructor(private readonly scene: Phaser.Scene) {
    this.g = scene.add.graphics();
    this.root = scene.add.container(0, 0, [this.g]).setDepth(200).setVisible(false);
    const add = (x: number, y: number, text: string, size: number, color: string = S.ink) => {
      const t = scene.add.text(x, y, text, textStyle(size, color)).setOrigin(0.5);
      this.root.add(t);
      return t;
    };
    add(CX, TOP + 56, 'How to play', 42, S.title);

    STEPS.forEach((step, i) => {
      const y = ROW_Y0 + i * ROW_GAP;
      add(LEFT + 30, y, String(i + 1), 22, S.white);
      const t = add(TEXT_X, y, step.text, 21);
      t.setOrigin(0, 0.5).setLineSpacing(4);
    });

    add(
      CX + 30,
      TOP + H - 96,
      'Glowing things need you. The bar at the bottom says what to do.',
      19,
      S.inkSoft,
    );
    this.footer = add(CX, TOP + H - 44, 'Tap to start', 30, S.tip);
    scene.tweens.add({
      targets: this.footer,
      alpha: 0.45,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // One label per bubble in the picture strips (bubbles breathe, so they redraw per frame).
    for (const step of STEPS) {
      this.stepLabels.push(
        step.parts
          .filter((p) => typeof p !== 'function')
          .map(() => {
            const label = scene.add.text(0, 0, '', textStyle(20, S.ink));
            this.root.add(label);
            return label;
          }),
      );
    }
  }

  private readonly stepLabels: Phaser.GameObjects.Text[][] = [];

  get isOpen(): boolean {
    return this.open;
  }

  show(firstTime: boolean): void {
    this.open = true;
    this.footer.setText(firstTime ? 'Tap to start' : 'Tap to keep playing');
    this.root.setVisible(true).setAlpha(0);
    this.scene.tweens.add({ targets: this.root, alpha: 1, duration: 200 });
  }

  hide(): void {
    this.open = false;
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: 160,
      onComplete: () => this.root.setVisible(this.open),
    });
  }

  update(timeMs: number): void {
    if (!this.root.visible) return;
    const g = this.g;
    g.clear();
    // Dim the room behind.
    g.fillStyle(C.ink, 0.35);
    g.fillRect(0, 0, 1280, 720);
    g.fillStyle(0x000000, 0.15);
    g.fillRoundedRect(LEFT + 4, TOP + 8, W, H, 36);
    g.fillStyle(C.white, 1);
    g.fillRoundedRect(LEFT, TOP, W, H, 36);
    g.lineStyle(4, C.floorLine, 1);
    g.strokeRoundedRect(LEFT + 8, TOP + 8, W - 16, H - 16, 30);

    STEPS.forEach((_s, i) => {
      const y = ROW_Y0 + i * ROW_GAP;
      g.fillStyle(C.floor, 1);
      g.fillRoundedRect(LEFT + 54, y - 36, TEXT_X - LEFT - 70, 72, 20);
      g.fillStyle(C.marker, 1);
      g.fillCircle(LEFT + 30, y, 16);
    });
    STEPS.forEach((step, i) => {
      const y = ROW_Y0 + i * ROW_GAP;
      const labels = this.stepLabels[i] ?? [];
      let x = ICON_X;
      let li = 0;
      for (const part of step.parts) {
        if (typeof part === 'function') {
          const w = part === arrow ? 24 : 72;
          part(g, x + w / 2, y);
          x += w;
        } else {
          const label = labels[li++];
          if (label) x += drawBubble(g, label, { x, y: y - 6 }, part, timeMs) + 8;
        }
      }
    });

    // A sample glow next to the "glowing things" line.
    const gx = CX - 380;
    drawGlow(g, 64, 40, timeMs, 14, gx, TOP + H - 96);
    miniTable(g, gx, TOP + H - 94);
  }
}
