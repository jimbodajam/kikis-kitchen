/**
 * Dev-only hand-made GameStates covering every visual state, rendered frozen with
 * `?fixture=1`, `?fixture=2` or `?fixture=3` (soft close). Pure (no Phaser) so tests can reuse it.
 *
 * This builds a fresh state for display; it never touches a live shift's state.
 */
import { createInitialState, type GameState, type Party, type PartyStatus } from '../sim';

function party(
  id: number,
  status: PartyStatus,
  size: number,
  hearts: number,
  tableId: string | null,
  type: Party['type'] = 'regular',
  orderId: number | null = null,
): Party {
  return {
    id,
    type,
    size,
    status,
    hearts,
    statusTimerMs: status === 'reading' || status === 'eating' ? 3000 : 0,
    tableId,
    orderId,
    arrivedAtMs: id * 1000,
  };
}

export function buildFixture(variant: number): GameState {
  const s = createInitialState({ seed: 1 });
  s.timeMs = 72_000;
  s.tips = 46;
  s.chain = { kind: 'serve', count: 3 };
  s.stats = { partiesServed: 5, walkouts: 1, bestChain: 3 };

  const seat = (tableId: string, partyId: number | null, status: 'occupied' | 'dirty') => {
    const t = s.tables.find((x) => x.id === tableId);
    if (t) {
      t.status = status;
      t.partyId = partyId;
    }
  };

  if (variant === 3) {
    // Soft close: the timer ran out, the line went home, seated tables still need finishing.
    s.phase = 'closing';
    s.timeMs = s.balance.shiftLengthMs + 4_000;
    s.parties = [
      party(3, 'readyToPay', 2, 3.1, 't1'),
      party(4, 'eating', 2, 4.2, 't2', 'hurried', 8),
      party(5, 'waitingForFood', 4, 2.2, 't4', 'regular', 9),
    ];
    seat('t1', 3, 'occupied');
    seat('t2', 4, 'occupied');
    seat('t3', null, 'dirty');
    seat('t4', 5, 'occupied');
    s.kitchen = { cooking: [], ready: [{ orderId: 9, tableId: 't4' }] };
    s.server.pos = { x: 760, y: 360 };
    s.server.hands = [];
    s.server.tickets = [];
    s.server.current = null;
    s.server.queue = [];
    s.chain = { kind: null, count: 0 };
    return s;
  }

  if (variant === 2) {
    s.parties = [
      party(1, 'inLine', 4, 1.2, null, 'hurried'),
      party(3, 'eating', 2, 3.5, 't1', 'regular', 7),
      party(4, 'readyToPay', 2, 2.0, 't2', 'hurried', 8),
      party(5, 'reading', 3, 5, 't4'),
    ];
    seat('t1', 3, 'occupied');
    seat('t2', 4, 'occupied');
    seat('t3', null, 'dirty');
    seat('t4', 5, 'occupied');
    s.kitchen = { cooking: [], ready: [] };
    s.server.pos = { x: 620, y: 600 };
    s.server.hands = [{ kind: 'dirty', fromTableId: 't3' }];
    s.server.tickets = [];
    s.server.current = { target: { kind: 'tub' }, phase: 'walking', remainingMs: 0 };
    s.server.queue = [{ kind: 'table', tableId: 't2' }];
    s.chain = { kind: 'collect', count: 1 };
    return s;
  }

  s.parties = [
    party(1, 'inLine', 2, 4.6, null),
    party(2, 'inLine', 3, 2.4, null, 'hurried'),
    party(6, 'inLine', 1, 0.7, null),
    party(3, 'reading', 2, 5, 't1'),
    party(4, 'readyToOrder', 1, 3.2, 't2', 'hurried'),
    party(5, 'waitingForFood', 4, 1.6, 't4', 'regular', 4),
  ];
  seat('t1', 3, 'occupied');
  seat('t2', 4, 'occupied');
  seat('t3', null, 'dirty');
  seat('t4', 5, 'occupied');
  s.kitchen = {
    cooking: [
      { orderId: 5, tableId: 't2', remainingMs: 2500 },
      { orderId: 6, tableId: 't1', remainingMs: 5200 },
    ],
    ready: [{ orderId: 4, tableId: 't4' }],
  };
  s.server.pos = { x: 860, y: 300 };
  s.server.hands = [
    { kind: 'dish', orderId: 3, tableId: 't4' },
    { kind: 'dirty', fromTableId: 't3' },
  ];
  s.server.tickets = [
    { orderId: 9, tableId: 't2' },
    { orderId: 10, tableId: 't1' },
  ];
  s.server.current = { target: { kind: 'counter' }, phase: 'walking', remainingMs: 0 };
  s.server.queue = [
    { kind: 'table', tableId: 't4' },
    { kind: 'table', tableId: 't3' },
    { kind: 'tub' },
    { kind: 'table', tableId: 't4' },
  ];
  return s;
}
