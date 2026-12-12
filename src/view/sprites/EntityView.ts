import Phaser from 'phaser';

/**
 * Base for renderers. `root` is placed at the entity's (smoothed) position each frame;
 * `fx` is a child container that effects (shake, bounce) may tween freely without fighting
 * the per-frame positioning. Inside `fx`, back to front: `under` (glows, shadows),
 * `art` (sprites), then `g` (greybox shapes and overlays like hearts and bubbles).
 * Subclasses redraw the graphics from state every frame.
 */
export class EntityView {
  readonly root: Phaser.GameObjects.Container;
  readonly fx: Phaser.GameObjects.Container;
  readonly g: Phaser.GameObjects.Graphics;
  readonly under: Phaser.GameObjects.Graphics;
  readonly art: Phaser.GameObjects.Container;

  constructor(
    protected readonly scene: Phaser.Scene,
    x: number,
    y: number,
    depth: number,
  ) {
    this.under = scene.add.graphics();
    this.art = scene.add.container(0, 0);
    this.g = scene.add.graphics();
    this.fx = scene.add.container(0, 0, [this.under, this.art, this.g]);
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

  /** Add a sprite to the art layer, scaled from its stored (2x) size. */
  protected addSprite(
    key: string,
    x: number,
    y: number,
    scale: number,
    originY = 0.5,
  ): Phaser.GameObjects.Image {
    const img = this.scene.add.image(x, y, key).setScale(scale).setOrigin(0.5, originY);
    this.art.add(img);
    return img;
  }

  destroy(): void {
    this.scene.tweens.killTweensOf(this.fx);
    this.root.destroy();
  }
}
