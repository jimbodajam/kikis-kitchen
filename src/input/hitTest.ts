/**
 * Pure tap -> Command mapping. No Phaser, no DOM: unit tested in tests/view/.
 *
 * Flow: hitTest() finds what is under a logical point, then mapTap() turns that hit plus
 * the current selection into commands and the next selection.
 */
import type { Command, GameState, PartyId, TableId } from '../sim';
import {
  HUD_BUTTONS,
  type HudButtonId,
  counterHitRect,
  linePartyHitRect,
  partiesInLine,
  rectContains,
  tableHitRect,
  tubHitRect,
} from '../view/geometry';

export type Hit =
  | { kind: 'button'; id: HudButtonId }
  | { kind: 'party'; partyId: PartyId }
  | { kind: 'table'; tableId: TableId }
  | { kind: 'counter' }
  | { kind: 'tub' };

/** What is under (x, y) in logical 1280x720 space. HUD buttons win over the room. */
export function hitTest(state: GameState, x: number, y: number): Hit | null {
  for (const id of Object.keys(HUD_BUTTONS) as HudButtonId[]) {
    if (rectContains(HUD_BUTTONS[id], x, y)) return { kind: 'button', id };
  }
  for (const party of partiesInLine(state)) {
    const r = linePartyHitRect(state, party.id);
    if (r && rectContains(r, x, y)) return { kind: 'party', partyId: party.id };
  }
  for (const table of state.tables) {
    if (rectContains(tableHitRect(state, table), x, y)) {
      return { kind: 'table', tableId: table.id };
    }
  }
  if (rectContains(counterHitRect(state), x, y)) return { kind: 'counter' };
  if (rectContains(tubHitRect(state), x, y)) return { kind: 'tub' };
  return null;
}

/** View-only actions that do not touch the sim. */
export type UiAction = 'togglePause' | 'openHelp' | 'toggleHints';

export interface TapResult {
  commands: Command[];
  /** The selected party in line after this tap (null = nothing selected). */
  selection: PartyId | null;
  ui: UiAction[];
}

/** True if the party could sit at the table right now (the sim still has the final say). */
export function canSeat(state: GameState, partyId: PartyId, tableId: TableId): boolean {
  const party = state.parties.find((p) => p.id === partyId);
  const table = state.tables.find((t) => t.id === tableId);
  return (
    !!party &&
    !!table &&
    party.status === 'inLine' &&
    table.status === 'free' &&
    table.capacity >= party.size
  );
}

/**
 * Rules:
 * - Tap a party in line: select it (tap it again to deselect).
 * - With a party selected, tap a table: send `seat`. If it fits, the selection clears; if
 *   not, the sim rejects it (the view bounces) and the selection stays so you can retry.
 * - With a party selected, tap anything else: cancel the selection only.
 * - No selection, tap a FREE table: seat the first party in line that fits (the natural
 *   "tap the table to seat them" gesture). If none fits, try the front party so the sim
 *   rejects it with visible feedback. If nobody is waiting, do nothing (no pointless walk).
 * - No selection: tap any other table, the counter or the tub to send `interact`.
 * - HUD buttons work regardless and keep the selection.
 */
export function mapTap(state: GameState, selection: PartyId | null, hit: Hit | null): TapResult {
  // Drop a stale selection (the party walked out or was seated).
  if (selection !== null && !partiesInLine(state).some((p) => p.id === selection)) {
    selection = null;
  }

  if (hit?.kind === 'button') {
    if (hit.id === 'clearQueue') return { commands: [{ type: 'clearQueue' }], selection, ui: [] };
    const ui: Record<Exclude<HudButtonId, 'clearQueue'>, UiAction> = {
      pause: 'togglePause',
      help: 'openHelp',
      hints: 'toggleHints',
    };
    return { commands: [], selection, ui: [ui[hit.id]] };
  }

  if (hit?.kind === 'party') {
    return { commands: [], selection: selection === hit.partyId ? null : hit.partyId, ui: [] };
  }

  if (selection !== null) {
    if (hit?.kind === 'table') {
      const fits = canSeat(state, selection, hit.tableId);
      return {
        commands: [{ type: 'seat', partyId: selection, tableId: hit.tableId }],
        selection: fits ? null : selection,
        ui: [],
      };
    }
    return { commands: [], selection: null, ui: [] };
  }

  if (!hit) return { commands: [], selection: null, ui: [] };

  if (hit.kind === 'table' && state.tables.find((t) => t.id === hit.tableId)?.status === 'free') {
    const line = partiesInLine(state);
    const party = line.find((p) => canSeat(state, p.id, hit.tableId)) ?? line[0];
    return {
      commands: party ? [{ type: 'seat', partyId: party.id, tableId: hit.tableId }] : [],
      selection: null,
      ui: [],
    };
  }

  const target =
    hit.kind === 'table' ? { kind: 'table' as const, tableId: hit.tableId } : { kind: hit.kind };
  return { commands: [{ type: 'interact', target }], selection: null, ui: [] };
}
