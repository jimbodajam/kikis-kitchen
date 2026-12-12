import type { Layout } from '../sim/types';

/**
 * Room layout in logical 1280x720 space.
 *  - Door + waiting line on the left.
 *  - 2x2 grid of tables in the middle (top row 2-seaters, bottom row 4-seaters).
 *  - Kitchen counter top-right, dish tub bottom-right.
 */
export const DEFAULT_LAYOUT: Layout = {
  width: 1280,
  height: 720,
  serverStart: { x: 960, y: 360 },
  door: { x: 60, y: 640 },
  lineSlots: [
    { x: 110, y: 160 },
    { x: 110, y: 280 },
    { x: 110, y: 400 },
    { x: 110, y: 520 },
  ],
  tables: [
    { id: 't1', capacity: 2, pos: { x: 400, y: 220 }, serviceSpot: { x: 400, y: 320 } },
    { id: 't2', capacity: 2, pos: { x: 680, y: 220 }, serviceSpot: { x: 680, y: 320 } },
    { id: 't3', capacity: 4, pos: { x: 400, y: 500 }, serviceSpot: { x: 400, y: 600 } },
    { id: 't4', capacity: 4, pos: { x: 680, y: 500 }, serviceSpot: { x: 680, y: 600 } },
  ],
  counter: { pos: { x: 1080, y: 150 }, serviceSpot: { x: 1000, y: 210 } },
  tub: { pos: { x: 1120, y: 590 }, serviceSpot: { x: 1030, y: 590 } },
};
