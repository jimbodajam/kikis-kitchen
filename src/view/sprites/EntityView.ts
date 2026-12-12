import Phaser from 'phaser';

/**
 * Base for greybox renderers. `root` is placed at the entity's (smoothed) position each
 * frame; `fx` is a child container that effects (shake, bounce) may tween freely without
 * fighting the per-frame positioning. Subclasses redraw `g` from state every frame.
 */
export class EntityView {
  readonly root: Phaser.GameObjects.Container;
  readonly fx: Phaser.GameObjects.Container;
  readonly g: Phaser.GameObjects.Graphics;

  constructor(
    protected readonly scene: Phaser.Scene,
    x: number,
    y: number,
    depth: number,
  ) {
    this.g = scene.add.graphics();
    this.fx = scene.add.container(0, 0, [this.g]);
    this.root = scene.add.container(x, y, [this.fx]).setDepth(depth);
  }

  get x(): number {
    return this.root.x;
  }

  get y(): number {
    return this.root.y;
  }

  protected addText(
    x: number,
    y: number,
    style: Phaser.Types.GameObjects.Text.TextStyle,
  ): Phaser.GameObjects.Text {
    const t = this.scene.add.text(x, y, '', style).setOrigin(0.5);
    this.fx.add(t);
    return t;
  }

  destroy(): void {
    this.scene.tweens.killTweensOf(this.fx);
    this.root.destroy();
  }
}
