import { describe, expect, it } from 'vitest';
import { parseLaunchOptions } from '../../src/view/launchOptions';

describe('parseLaunchOptions', () => {
  it('reads a numeric seed, else null', () => {
    expect(parseLaunchOptions('?seed=42', false).seed).toBe(42);
    expect(parseLaunchOptions('?seed=abc', false).seed).toBeNull();
    expect(parseLaunchOptions('', false).seed).toBeNull();
  });

  it('only honours dev flags in dev builds', () => {
    expect(parseLaunchOptions('?fixture=2&fx=1&scene=summary', true)).toEqual({
      seed: null,
      fixture: 2,
      demoFx: true,
      scene: 'summary',
    });
    expect(parseLaunchOptions('?fixture=2&fx=1&scene=summary', false)).toEqual({
      seed: null,
      fixture: 0,
      demoFx: false,
      scene: null,
    });
  });
});
