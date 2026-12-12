import type { GameEvent, GameState } from './types';

/** Fixed simulation step used by the view's accumulator. */
export const TICK_MS = 50;

/**
 * Advance the simulation by dtMs (mutates state). Returns events produced.
 * STUB (M1 implements): spawning, timers, heart drain, walkouts, server movement and
 * action resolution, cooking, chain/tips, shift end.
 */
export function tick(state: GameState, dtMs: number): GameEvent[] {
  if (state.phase === 'ended') return [];
  state.timeMs += dtMs;
  return [];
}
