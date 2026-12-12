import type { Command, GameEvent, GameState } from './types';

/**
 * Apply a player command (mutates state). Returns events (e.g. partySeated, commandRejected).
 * STUB (M1 implements validation, seating and queueing).
 */
export function applyCommand(_state: GameState, _command: Command): GameEvent[] {
  return [];
}
