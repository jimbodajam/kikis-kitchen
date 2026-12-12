/**
 * Turn picked variants into game-ready sprites.
 *
 *   npm run art:process                (all picks -> public/assets/sprites/<id>.png + index.json)
 *   npm run art:process -- --promote   (also copy picked probes into the reference folders:
 *                                       hero-idle -> art/reference/character/, the rest ->
 *                                       art/reference/style/)
 *
 * For each pick: make sure the background is transparent (fallback: flood-remove a flat
 * background colour from the edges if the model returned an opaque image), trim empty
 * margins, then scale down to fit the asset's box. Opaque tiles are cover-resized instead.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { ASSETS, type ArtAsset } from './manifest';
import { readPicks } from './picks';
import { CHARACTER_REFS, RAW, SPRITES, STYLE_REFS } from './paths';

export interface RawImage {
  data: Buffer;
  width: number;
  height: number;
}

/** True if any pixel is not fully opaque. Pure. */
export function hasTransparency(img: RawImage): boolean {
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i]! < 250) return true;
  return false;
}

/**
 * Fallback for opaque output: flood-fill from every edge pixel through pixels close to the
 * average corner colour, making them transparent. Interior regions of the same colour that
 * are not connected to the edge are kept. Mutates and returns img. Pure apart from that.
 */
export function floodRemoveBackground(img: RawImage, tolerance = 28): RawImage {
  const { data, width: w, height: h } = img;
  const corners = [0, w - 1, (h - 1) * w, h * w - 1];
  const bg = [0, 1, 2].map((c) => corners.reduce((s, p) => s + data[p * 4 + c]!, 0) / 4);
  const close = (p: number) =>
    Math.abs(data[p * 4]! - bg[0]!) +
      Math.abs(data[p * 4 + 1]! - bg[1]!) +
      Math.abs(data[p * 4 + 2]! - bg[2]!) <=
    tolerance * 3;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (p: number) => {
    if (!seen[p] && close(p)) {
      seen[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (stack.length) {
    const p = stack.pop()!;
    data[p * 4 + 3] = 0;
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < w * (h - 1)) push(p + w);
  }
  removeEnclosedChroma(img, bg as [number, number, number]);
  despillEdges(img, bg as [number, number, number]);
  return img;
}

/**
 * The flood fill only reaches backdrop connected to the edge. With a chroma backdrop (green
 * or magenta) the backdrop also shows through enclosed gaps, like between chair slats, and in
 * shadowed darker shades. Nothing in the cafe palette is that saturated, so clear every pixel
 * dominated by the backdrop's channel(s). A white backdrop is left alone (white can be in the
 * subject). Mutates img.
 */
export function removeEnclosedChroma(img: RawImage, bg: [number, number, number]): void {
  const [br, bgG, bb] = bg;
  const green = bgG > 180 && br < 100 && bb < 100;
  const magenta = br > 180 && bb > 180 && bgG < 100;
  if (!green && !magenta) return;
  const { data } = img;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const dominance = green ? g - Math.max(r, b) : Math.min(r, b) - g;
    // 45: clears dull backdrop in contact shadows; real greens (basil, sage) measure under 45.
    if (dominance > 45) data[i + 3] = 0;
  }
}

/**
 * Remove colour bleed from a keyed backdrop on the outline: for opaque pixels within two
 * pixels of the removed background, cap the channel(s) the backdrop boosted (green for a
 * green screen, red and blue for magenta) at the level of the others. A white backdrop needs
 * nothing. Mutates img.
 */
export function despillEdges(img: RawImage, bg: [number, number, number]): void {
  const [br, bgG, bb] = bg;
  const green = bgG > 180 && br < 100 && bb < 100;
  const magenta = br > 180 && bb > 180 && bgG < 100;
  if (!green && !magenta) return;
  const { data, width: w, height: h } = img;
  const transparent = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] === 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] === 0) continue;
      let nearEdge = false;
      for (let dy = -2; dy <= 2 && !nearEdge; dy++) {
        for (let dx = -2; dx <= 2 && !nearEdge; dx++) nearEdge = transparent(x + dx, y + dy);
      }
      if (!nearEdge) continue;
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;
      if (green) data[i + 1] = Math.min(g, Math.max(r, b));
      else {
        data[i] = Math.min(r, Math.max(g, b));
        data[i + 2] = Math.min(b, Math.max(g, r));
      }
    }
  }
}

/** Process one image buffer for an asset. Returns PNG bytes plus the final size. */
export async function processSprite(
  input: Buffer,
  asset: Pick<ArtAsset, 'fit' | 'opaque'>,
): Promise<{ png: Buffer; width: number; height: number; keyed: boolean }> {
  if (asset.opaque) {
    const png = await sharp(input)
      .resize(asset.fit.w, asset.fit.h, { fit: 'cover' })
      .png({ compressionLevel: 9 })
      .toBuffer();
    return { png, width: asset.fit.w, height: asset.fit.h, keyed: false };
  }
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const img: RawImage = { data, width: info.width, height: info.height };
  const keyed = !hasTransparency(img);
  if (keyed) floodRemoveBackground(img);
  const trimmed = await sharp(img.data, {
    raw: { width: img.width, height: img.height, channels: 4 },
  })
    .trim({ threshold: 1 })
    .png()
    .toBuffer();
  const out = await sharp(trimmed)
    .resize(asset.fit.w, asset.fit.h, { fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toBuffer({ resolveWithObject: true });
  return { png: out.data, width: out.info.width, height: out.info.height, keyed };
}

async function main(): Promise<void> {
  const promote = process.argv.includes('--promote');
  const picks = readPicks();
  const ids = Object.keys(picks);
  if (ids.length === 0) {
    console.log('No picks yet. Review art/raw/gallery.html, then fill in art/picks.json.');
    return;
  }
  mkdirSync(SPRITES, { recursive: true });
  const index: Record<string, { w: number; h: number }> = {};
  for (const id of ids) {
    const asset = ASSETS.find((a) => a.id === id)!;
    const src = join(RAW, id, `${picks[id]}.png`);
    if (!existsSync(src)) {
      console.warn(`! ${id}: ${picks[id]} not found in art/raw (generate it, or fix the pick)`);
      continue;
    }
    const out = await processSprite(readFileSync(src), asset);
    writeFileSync(join(SPRITES, `${id}.png`), out.png);
    index[id] = { w: out.width, h: out.height };
    console.log(
      `  ${id}: ${picks[id]} -> ${out.width}x${out.height}${out.keyed ? ' (background keyed out)' : ''}`,
    );
    if (promote) {
      // Probes define the style (except the hero, so customers don't all come out blonde).
      // The hero and each standing customer become character references for their poses.
      const dirs: [string, string][] = [];
      if (asset.group === 'probe' && id !== 'hero-idle') dirs.push([STYLE_REFS, 'style']);
      if (id === 'hero-idle' || /^customer-[a-z]+-\d+$/.test(id)) {
        dirs.push([CHARACTER_REFS, 'character']);
      }
      for (const [dir, name] of dirs) {
        mkdirSync(dir, { recursive: true });
        // A larger copy keeps detail for the model to learn from.
        const ref = await processSprite(readFileSync(src), { fit: { w: 768, h: 768 } });
        writeFileSync(join(dir, `${id}.png`), ref.png);
        console.log(`    promoted to art/reference/${name}/${id}.png`);
      }
    }
  }
  writeFileSync(join(SPRITES, 'index.json'), JSON.stringify(index, null, 2) + '\n');
  console.log(`Wrote ${Object.keys(index).length} sprite(s) to public/assets/sprites/`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
