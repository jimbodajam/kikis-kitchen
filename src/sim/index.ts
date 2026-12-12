/** Public API of the simulation. Other layers import from here only. */
export * from './types';
export { createInitialState, type CreateStateOptions } from './state';
export { tick, TICK_MS } from './tick';
export { applyCommand } from './commands';
export { createRng, randInt, type Rng } from './rng';
