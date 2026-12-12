import { findParty, findTable, rollDuration } from './helpers';
import type { Command, GameEvent, GameState, RejectReason } from './types';

/**
 * Apply a player command (mutates state). Returns events (partySeated, commandRejected).
 * Never throws: an invalid command produces a single commandRejected event and changes nothing.
 */
export function applyCommand(state: GameState, command: Command): GameEvent[] {
  const reject = (reason: RejectReason): GameEvent[] => [
    { type: 'commandRejected', command, reason },
  ];
  if (state.phase === 'ended') return reject('shiftEnded');

  switch (command.type) {
    case 'seat': {
      const party = findParty(state, command.partyId);
      if (!party) return reject('unknownParty');
      if (party.status !== 'inLine') return reject('partyNotInLine');
      const table = findTable(state, command.tableId);
      if (!table) return reject('unknownTable');
      if (table.status !== 'free') return reject('tableNotFree');
      if (table.capacity < party.size) return reject('tableTooSmall');

      party.status = 'reading';
      party.tableId = table.id;
      party.statusTimerMs = rollDuration(state, state.balance.readingMs);
      table.status = 'occupied';
      table.partyId = party.id;
      return [{ type: 'partySeated', partyId: party.id, tableId: table.id }];
    }

    case 'interact': {
      const target = command.target;
      if (target.kind === 'table' && !findTable(state, target.tableId)) {
        return reject('unknownTable');
      }
      if (state.server.queue.length >= state.balance.maxQueue) return reject('queueFull');
      state.server.queue.push({ ...target });
      return [];
    }

    case 'clearQueue':
      state.server.queue.length = 0;
      return [];

    default:
      // Unreachable for well-typed callers; keeps the sim from throwing on bad input.
      return [];
  }
}
