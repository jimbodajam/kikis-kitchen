import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { estimateCost, parseGenArgs } from './args';
import { loadApiKey, parseDotEnv } from './env';
import { renderGallery } from './gallery';
import { ASSETS, SPRITE_RULES, STYLE_GUIDE, TILE_RULES, findAsset } from './manifest';
import { validatePicks } from './picks';
import { floodRemoveBackground, hasTransparency, processSprite } from './process';
import { buildPrompt } from './prompt';

const asset = (id: string) => findAsset(id)!;

describe('manifest', () => {
  it('has unique ids and sane sizes', () => {
    const ids = ASSETS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ASSETS) {
      expect(a.id).toMatch(/^[a-z0-9-]+$/);
      expect(a.fit.w).toBeGreaterThan(0);
      expect(a.fit.h).toBeGreaterThan(0);
      expect(a.subject.length).toBeGreaterThan(10);
    }
  });

  it('only hero assets use the private hero photos', () => {
    for (const a of ASSETS) {
      const isHero = a.id.startsWith('hero-');
      expect(a.refs.includes('hero')).toBe(isHero);
    }
  });

  it('has a probe set to lock the style first', () => {
    const probes = ASSETS.filter((a) => a.group === 'probe').map((a) => a.id);
    expect(probes).toEqual(
      expect.arrayContaining(['table-2', 'customer-regular-1', 'plate-meal-1', 'hero-idle']),
    );
  });
});

describe('buildPrompt', () => {
  it('always includes the style guide, the camera and the sprite rules', () => {
    const p = buildPrompt(asset('table-2'), { hasStyleRefs: false });
    expect(p).toContain(STYLE_GUIDE);
    expect(p).toContain('three-quarter top-down');
    expect(p).toContain(SPRITE_RULES);
    expect(p).toContain('Subject: A small square wooden cafe table');
    expect(p).not.toContain('style reference');
  });

  it('mentions style references only when they exist', () => {
    expect(buildPrompt(asset('table-4'), { hasStyleRefs: true })).toContain(
      'attached style reference sprites',
    );
  });

  it('explains the hero photos are for likeness only', () => {
    const p = buildPrompt(asset('hero-idle'), { hasStyleRefs: false });
    expect(p).toContain('character reference photos');
    expect(p).toContain('only for her likeness');
  });

  it('uses tile rules, not sprite rules, for the floor', () => {
    const p = buildPrompt(asset('floor'), { hasStyleRefs: false });
    expect(p).toContain(TILE_RULES);
    expect(p).not.toContain(SPRITE_RULES);
  });
});

describe('parseGenArgs', () => {
  it('selects by group, ids or --all, with options', () => {
    const r = parseGenArgs(['--group', 'probe', '--variants', '4', '--dry-run']);
    expect(r.assets.every((a) => a.group === 'probe')).toBe(true);
    expect(r).toMatchObject({ variants: 4, dryRun: true, force: false });
    expect(parseGenArgs(['table-4', 'counter']).assets.map((a) => a.id)).toEqual([
      'table-4',
      'counter',
    ]);
    expect(parseGenArgs(['--all']).assets).toHaveLength(ASSETS.length);
  });

  it('rejects bad input with a helpful message', () => {
    expect(() => parseGenArgs([])).toThrow(/Nothing selected/);
    expect(() => parseGenArgs(['nope'])).toThrow(/Unknown asset id/);
    expect(() => parseGenArgs(['--group', 'x'])).toThrow(/--group/);
    expect(() => parseGenArgs(['--all', '--variants', '0'])).toThrow(/--variants/);
    expect(() => parseGenArgs(['--all', '--wat'])).toThrow(/Unknown option/);
  });

  it('estimates cost per image', () => {
    expect(estimateCost([{ size: '1K' }, { size: '2K' }])).toBeCloseTo(0.268);
  });
});

describe('env', () => {
  it('parses .env style files', () => {
    expect(
      parseDotEnv('# c\nGEMINI_API_KEY="abc"\nexport OTHER = x y \nbad line\nQ=\'z\''),
    ).toEqual({ GEMINI_API_KEY: 'abc', OTHER: 'x y', Q: 'z' });
  });

  it('prefers the environment, then .env.local', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kk-env-'));
    const file = join(dir, '.env.local');
    expect(loadApiKey(file, {})).toBeUndefined();
    writeFileSync(file, 'GEMINI_API_KEY=from-file\n');
    expect(loadApiKey(file, {})).toBe('from-file');
    expect(loadApiKey(file, { GEMINI_API_KEY: 'from-env' })).toBe('from-env');
  });
});

describe('picks', () => {
  it('validates ids and variant names', () => {
    expect(validatePicks({ 'table-2': 'v01' })).toEqual([]);
    expect(validatePicks([])).toHaveLength(1);
    expect(validatePicks({ nope: 'v01', 'table-2': '3' })).toHaveLength(2);
  });
});

describe('gallery', () => {
  it('renders variants, marks picks and escapes text', () => {
    const html = renderGallery(
      [{ asset: { ...asset('table-2'), subject: 'a <b> & "c"' }, variants: ['v01', 'v02'] }],
      { 'table-2': 'v02' },
    );
    expect(html).toContain('table-2/v01.png');
    expect(html).toContain('value="v02" checked');
    expect(html).toContain('a &lt;b&gt; &amp; &quot;c&quot;');
  });
});

/** A w x h RGBA image: background colour with an opaque square in the middle. */
async function square(
  w: number,
  h: number,
  bg: { r: number; g: number; b: number; alpha: number },
): Promise<Buffer> {
  const inner = await sharp({
    create: {
      width: w / 2,
      height: h / 2,
      channels: 4,
      background: { r: 200, g: 40, b: 90, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
  return sharp({ create: { width: w, height: h, channels: 4, background: bg } })
    .composite([{ input: inner, left: w / 4, top: h / 4 }])
    .png()
    .toBuffer();
}

describe('processSprite', () => {
  it('trims transparent margins and fits the box without enlarging', async () => {
    const png = await square(400, 200, { r: 0, g: 0, b: 0, alpha: 0 });
    const out = await processSprite(png, { fit: { w: 100, h: 100 } });
    expect(out.keyed).toBe(false);
    // The 200x100 subject is trimmed out, then fit into 100x100 -> 100x50.
    expect([out.width, out.height]).toEqual([100, 50]);
    const small = await processSprite(png, { fit: { w: 1000, h: 1000 } });
    expect([small.width, small.height]).toEqual([200, 100]);
  });

  it('keys out a flat opaque background as a fallback', async () => {
    const png = await square(200, 200, { r: 255, g: 255, b: 255, alpha: 1 });
    const out = await processSprite(png, { fit: { w: 500, h: 500 } });
    expect(out.keyed).toBe(true);
    expect([out.width, out.height]).toEqual([100, 100]);
  });

  it('cover-resizes opaque tiles to exactly the box', async () => {
    const png = await square(300, 200, { r: 230, g: 200, b: 160, alpha: 1 });
    const out = await processSprite(png, { fit: { w: 128, h: 128 }, opaque: true });
    expect([out.width, out.height]).toEqual([128, 128]);
  });

  it('flood fill keeps interior pixels that match the background but are enclosed', () => {
    // 5x5 white image with a red ring around a white centre pixel.
    const w = 5;
    const data = Buffer.alloc(w * w * 4, 255);
    for (const [x, y] of [
      [1, 1],
      [2, 1],
      [3, 1],
      [1, 2],
      [3, 2],
      [1, 3],
      [2, 3],
      [3, 3],
    ] as const) {
      const p = (y * w + x) * 4;
      data[p + 1] = 0;
      data[p + 2] = 0;
    }
    const img = floodRemoveBackground({ data, width: w, height: w });
    expect(img.data[(0 * w + 0) * 4 + 3]).toBe(0); // edge background removed
    expect(img.data[(2 * w + 2) * 4 + 3]).toBe(255); // enclosed centre kept
    expect(hasTransparency(img)).toBe(true);
  });
});
