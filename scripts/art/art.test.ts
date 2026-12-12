import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { estimateCost, parseGenArgs } from './args';
import { loadApiKey, parseDotEnv } from './env';
import { renderGallery } from './gallery';
import {
  ASSETS,
  HERO_DESCRIPTION,
  SPRITE_RULES,
  STYLE_GUIDE,
  TILE_RULES,
  findAsset,
} from './manifest';
import { validatePicks } from './picks';
import { floodRemoveBackground, hasTransparency, processSprite } from './process';
import { buildPrompt } from './prompt';
import { importImages, manualInstructions, nextVariant, promptCommand } from './manual';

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

  it('the hero is an original character: no photos, and her poses follow hero-idle', () => {
    for (const a of ASSETS) {
      expect(a.subject).not.toMatch(/photo|likeness|real person/i);
      // Every hero pose except the one that defines her uses the character reference.
      expect(a.refs.includes('character')).toBe(
        (a.id.startsWith('hero-') && a.id !== 'hero-idle') || a.id.endsWith('-sit'),
      );
    }
    expect(HERO_DESCRIPTION).toMatch(/blonde/);
    expect(HERO_DESCRIPTION).toMatch(/blue eyes/);
    expect(asset('hero-idle').subject).toContain(HERO_DESCRIPTION);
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

  it('asks hero poses to match the character reference only when one exists', () => {
    const withRef = buildPrompt(asset('hero-carry'), { hasStyleRefs: true, hasCharacterRef: true });
    expect(withRef).toContain('attached character reference sprite');
    expect(withRef).toContain('Draw exactly the same person');
    expect(buildPrompt(asset('hero-carry'), { hasStyleRefs: true })).not.toContain(
      'character reference',
    );
    expect(
      buildPrompt(asset('hero-idle'), { hasStyleRefs: true, hasCharacterRef: true }),
    ).not.toContain('character reference');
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

describe('manual route', () => {
  it('asks for a flat green backdrop instead of transparency', () => {
    const p = buildPrompt(asset('table-2'), { hasStyleRefs: false, backdrop: 'green' });
    expect(p).toContain('#00FF00');
    expect(p).toContain(SPRITE_RULES);
    expect(p).not.toContain('transparent background');
    expect(buildPrompt(asset('table-2'), { hasStyleRefs: false })).toContain(
      'fully transparent background',
    );
  });

  it('numbers imported variants after the existing ones', () => {
    expect(nextVariant([])).toBe('v01');
    expect(nextVariant(['v01.png', 'v01.json', 'v04.png', 'notes.txt'])).toBe('v05');
  });

  it('lists the reference images to upload, and says to promote hero-idle first', () => {
    const before = manualInstructions(asset('hero-carry'), {
      styleRefs: ['table-2.png'],
      characterRefs: [],
      backdrop: 'green',
    });
    // Poses attach only their own character (it already carries the style).
    expect(before).not.toContain('art/reference/style/table-2.png');
    expect(before).toContain('Pick and promote hero-idle first');
    expect(before).toContain('npm run art:import -- hero-carry');
    expect(before).toContain('ask for 2:3');
    const after = manualInstructions(asset('hero-carry'), {
      styleRefs: ['table-2.png'],
      characterRefs: ['hero-idle.png'],
      backdrop: 'green',
    });
    expect(after).toContain('art/reference/character/hero-idle.png');
    expect(after).toContain('Draw exactly the same person');
    expect(after).not.toContain('promote hero-idle first');
  });

  it('art:prompt defaults to green and refuses a transparent backdrop', () => {
    const dirs = { styleRefs: '/nope', characterRefs: '/nope' };
    expect(promptCommand(['table-2'], dirs)).toContain('#00FF00');
    expect(promptCommand(['table-2', '--bg', 'white'], dirs)).toContain('#FFFFFF');
    expect(() => promptCommand(['table-2', '--bg', 'transparent'], dirs)).toThrow(/--bg/);
  });

  it('imports downloads as PNG variants with a sidecar', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kk-import-'));
    const jpg = join(dir, 'download.jpg');
    await sharp({ create: { width: 8, height: 8, channels: 3, background: '#00ff00' } })
      .jpeg()
      .toFile(jpg);
    const raw = join(dir, 'raw');
    expect(await importImages('table-2', [jpg, jpg], raw)).toEqual(['v01', 'v02']);
    expect(await importImages('table-2', [jpg], raw)).toEqual(['v03']);
    const meta = JSON.parse(readFileSync(join(raw, 'table-2', 'v03.json'), 'utf8'));
    expect(meta).toMatchObject({ asset: 'table-2', variant: 'v03', importedFrom: 'download.jpg' });
    expect((await sharp(join(raw, 'table-2', 'v01.png')).metadata()).format).toBe('png');
    await expect(importImages('nope', [jpg], raw)).rejects.toThrow(/Unknown asset/);
    await expect(importImages('table-2', [join(dir, 'missing.png')], raw)).rejects.toThrow(
      /not found/,
    );
  });

  it('keys out a green screen and removes green spill from the outline', async () => {
    // Green backdrop, a beige square, and a 1px greenish fringe around it (like real spill).
    const fringe = await sharp({
      create: {
        width: 102,
        height: 102,
        channels: 4,
        background: { r: 150, g: 185, b: 120, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const body = await sharp({
      create: {
        width: 100,
        height: 100,
        channels: 4,
        background: { r: 220, g: 190, b: 150, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const png = await sharp({
      create: {
        width: 200,
        height: 200,
        channels: 4,
        background: { r: 0, g: 255, b: 0, alpha: 1 },
      },
    })
      .composite([
        { input: fringe, left: 49, top: 49 },
        { input: body, left: 50, top: 50 },
      ])
      .png()
      .toBuffer();
    const out = await processSprite(png, { fit: { w: 500, h: 500 } });
    expect(out.keyed).toBe(true);
    expect([out.width, out.height]).toEqual([102, 102]);
    const { data, info } = await sharp(out.png).raw().toBuffer({ resolveWithObject: true });
    const px = (x: number, y: number) => {
      const i = (y * info.width + x) * info.channels;
      return [data[i]!, data[i + 1]!, data[i + 2]!] as const;
    };
    const [r, g, b] = px(0, 51); // the fringe pixel on the left edge
    expect(g).toBeLessThanOrEqual(Math.max(r, b)); // no longer green-tinted
    expect(px(51, 51)).toEqual([220, 190, 150]); // the middle is untouched
  });
});

describe('enclosed green gaps', () => {
  it('removes green that shows through holes inside the subject, not just around it', async () => {
    // A brown frame (like chair slats) with a green hole in the middle, on a green backdrop.
    const frame = await sharp({
      create: {
        width: 100,
        height: 100,
        channels: 4,
        background: { r: 170, g: 110, b: 60, alpha: 1 },
      },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: 40,
              height: 40,
              channels: 4,
              background: { r: 20, g: 200, b: 20, alpha: 1 },
            },
          })
            .png()
            .toBuffer(),
          left: 30,
          top: 30,
        },
      ])
      .png()
      .toBuffer();
    const png = await sharp({
      create: {
        width: 200,
        height: 200,
        channels: 4,
        background: { r: 16, g: 238, b: 16, alpha: 1 },
      },
    })
      .composite([{ input: frame, left: 50, top: 50 }])
      .png()
      .toBuffer();
    const out = await processSprite(png, { fit: { w: 500, h: 500 } });
    const { data, info } = await sharp(out.png).raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3];
    expect(alpha(50, 50)).toBe(0); // the hole is now transparent
    expect(alpha(10, 50)).toBe(255); // the frame is kept
  });
});

describe('camera', () => {
  it('asks for a straight-on 3/4 view, never isometric', () => {
    const p = buildPrompt(asset('table-2'), { hasStyleRefs: false });
    expect(p).toContain('straight-on three-quarter');
    expect(p).toContain('NOT isometric');
    expect(asset('table-4').subject).toContain('facing in towards the table');
  });
});

describe('room and poses', () => {
  it('the room is an opaque full-scene backdrop with no furniture', () => {
    const room = asset('room');
    expect(room).toMatchObject({ opaque: true, view: 'scene', aspect: '16:9' });
    const p = buildPrompt(room, { hasStyleRefs: true });
    expect(p).toContain('filling the image edge to edge');
    expect(p).not.toContain('tile seamlessly');
    expect(room.subject).toMatch(/no tables, no chairs/);
  });

  it('each customer has a sitting pose that attaches that customer as reference', () => {
    const sit = asset('customer-regular-2-sit');
    expect(sit.base).toBe('customer-regular-2');
    expect(sit.subject).toContain('grey beard');
    expect(sit.subject).toContain('facing to the RIGHT');
    const text = manualInstructions(sit, {
      styleRefs: ['table-2.png'],
      characterRefs: ['hero-idle.png', 'customer-regular-2.png', 'customer-regular-3.png'],
      backdrop: 'green',
    });
    expect(text).toContain('art/reference/character/customer-regular-2.png');
    expect(text).not.toContain('hero-idle.png');
    expect(text).not.toContain('customer-regular-3.png');
  });

  it('server poses still attach hero-idle only', () => {
    const text = manualInstructions(asset('hero-walk-1'), {
      styleRefs: [],
      characterRefs: ['hero-idle.png', 'customer-regular-2.png'],
      backdrop: 'green',
    });
    expect(text).toContain('art/reference/character/hero-idle.png');
    expect(text).not.toContain('customer-regular-2.png');
  });
});
