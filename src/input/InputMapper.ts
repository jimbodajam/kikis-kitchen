import type Phaser from 'phaser';
import type { Command, GameState, PartyId } from '../sim';
import { type Hit, type UiAction, hitTest, mapTap } from './hitTest';

export interface InputMapperOptions {
  /** Send a command to the sim (via the scene). */
  issue: (command: Command) => void;
  /** View-only actions such as pause. */
  onUi: (action: UiAction) => void;
  /** While true, only HUD buttons respond (paused, shift over). */
  isBlocked: () => boolean;
  /** Called on every tap, for feedback such as a ripple. */
  onTap?: (x: number, y: number, hit: Hit | null) => void;
  /** An overlay (such as the How to play card) that swallows the tap when it returns true. */
  capture?: () => boolean;
}

/**
 * Thin Phaser wrapper: pointerdown -> hitTest -> mapTap -> commands. Owns the "selected
 * party in line" UI state, which renderers read for highlighting. Works the same for mouse
 * and touch (no hover, no right-click).
 */
export class InputMapper {
  selection: PartyId | null = null;

  constructor(
    scene: Phaser.Scene,
    private readonly getState: () => GameState,
    private readonly opts: InputMapperOptions,
  ) {
    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.button !== 0) return;
      this.tap(p.worldX, p.worldY);
    });
  }

  /** Handle a tap at a logical point. Public so dev tools can drive it. */
  tap(x: number, y: number): void {
    if (this.opts.capture?.()) return;
    const state = this.getState();
    const hit = hitTest(state, x, y);
    if (this.opts.isBlocked() && hit?.kind !== 'button') return;
    this.opts.onTap?.(x, y, hit);
    const result = mapTap(state, this.selection, hit);
    this.selection = result.selection;
    for (const action of result.ui) this.opts.onUi(action);
    for (const command of result.commands) this.opts.issue(command);
  }

  /** Called each frame so a selection disappears when its party leaves the line. */
  validate(state: GameState): void {
    if (this.selection === null) return;
    const p = state.parties.find((x) => x.id === this.selection);
    if (!p || p.status !== 'inLine') this.selection = null;
  }
}
