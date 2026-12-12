/** Options read from the page URL. Pure so it can be tested. */
export interface LaunchOptions {
  /** From `?seed=N`; null means pick a random seed per shift. */
  seed: number | null;
  /** Dev-only frozen fixture variant from `?fixture=N` (0 = off). */
  fixture: number;
  /** Dev-only: with a fixture, loop sample effects (`&fx=1`). */
  demoFx: boolean;
  /** Dev-only: jump straight to a scene (`?scene=summary`). */
  scene: string | null;
}

export function parseLaunchOptions(search: string, dev: boolean): LaunchOptions {
  const q = new URLSearchParams(search);
  const seedRaw = q.get('seed');
  const seed = seedRaw !== null && /^-?\d+$/.test(seedRaw) ? Number(seedRaw) >>> 0 : null;
  const fixture = dev ? Number(q.get('fixture') ?? 0) || 0 : 0;
  return {
    seed,
    fixture,
    demoFx: dev && q.get('fx') === '1',
    scene: dev ? q.get('scene') : null,
  };
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}
