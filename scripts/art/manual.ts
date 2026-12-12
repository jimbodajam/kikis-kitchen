/**
 * Helpers for the manual route: generate in the free Gemini web app, then bring the images
 * into the pipeline.
 *
 *   npm run art:prompt -- table-2 [--bg green|magenta|white]   (or --group probe / --all)
 *   npm run art:import -- table-2 "C:\Users\me\Downloads\image.png" [more files...]
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import sharp from 'sharp';
import { parseGenArgs } from './args';
import { type ArtAsset, characterBase, findAsset } from './manifest';
import { type Backdrop, BACKDROPS, buildPrompt } from './prompt';

/** Next free variant name given existing file names in an asset folder. Pure. */
export function nextVariant(existingFiles: string[]): string {
  const used = existingFiles
    .map((f) => /^v(\d{2})\.png$/.exec(f)?.[1])
    .filter((n): n is string => !!n)
    .map(Number);
  const next = (used.length ? Math.max(...used) : 0) + 1;
  if (next > 99) throw new Error('Too many variants (max v99). Delete some first.');
  return `v${String(next).padStart(2, '0')}`;
}

/** Copy-paste instructions for one asset in the web app. Pure. */
export function manualInstructions(
  asset: ArtAsset,
  opts: { styleRefs: string[]; characterRefs: string[]; backdrop: Backdrop },
): string {
  const uploads: string[] = [];
  if (asset.refs.includes('style')) {
    uploads.push(...opts.styleRefs.map((f) => `art/reference/style/${f}`));
  }
  const ownRef = opts.characterRefs.filter((f) => f === `${characterBase(asset)}.png`);
  if (asset.refs.includes('character')) {
    uploads.push(...ownRef.map((f) => `art/reference/character/${f}`));
  }
  const lines = [
    `=== ${asset.id} ===`,
    `Aspect ratio: ask for ${asset.aspect}${asset.size === '2K' ? ' at high resolution' : ''}.`,
  ];
  if (asset.refs.includes('character') && ownRef.length === 0) {
    lines.push(
      `! Pick and promote ${characterBase(asset)} first (npm run art:process -- --promote), so it looks the same in every pose.`,
    );
  }
  lines.push(
    uploads.length
      ? `Upload these with the prompt:\n${uploads.map((u) => `  - ${u}`).join('\n')}`
      : 'No reference images to upload yet.',
  );
  lines.push('Prompt (copy everything between the lines):');
  lines.push('-'.repeat(60));
  lines.push(
    buildPrompt(asset, {
      hasStyleRefs: asset.refs.includes('style') && opts.styleRefs.length > 0,
      hasCharacterRef: asset.refs.includes('character') && ownRef.length > 0,
      backdrop: opts.backdrop,
    }),
  );
  lines.push('-'.repeat(60));
  lines.push(`Then: npm run art:import -- ${asset.id} "<path to the downloaded image>"`);
  return lines.join('\n');
}

const listImages = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
        .sort()
    : [];

/** art:prompt: parse args (reuses art:gen selection) plus --bg. */
export function promptCommand(
  argv: string[],
  dirs: { styleRefs: string; characterRefs: string },
): string {
  const rest: string[] = [];
  let backdrop: Backdrop = 'green';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--bg') {
      const b = argv[++i] as Backdrop | undefined;
      if (!b || !BACKDROPS.includes(b) || b === 'transparent') {
        throw new Error('--bg must be green, magenta or white (the web app cannot do transparent)');
      }
      backdrop = b;
    } else rest.push(argv[i]!);
  }
  const { assets } = parseGenArgs(rest);
  const styleRefs = listImages(dirs.styleRefs);
  const characterRefs = listImages(dirs.characterRefs);
  return assets
    .map((a) => manualInstructions(a, { styleRefs, characterRefs, backdrop }))
    .join('\n\n');
}

/**
 * Import downloaded images as the next variants of an asset. Converts to PNG and writes a
 * sidecar like art:gen does. Returns the variant names created.
 */
export async function importImages(
  assetId: string,
  files: string[],
  rawDir: string,
): Promise<string[]> {
  if (!findAsset(assetId)) throw new Error(`Unknown asset id "${assetId}"`);
  if (files.length === 0) throw new Error('Give at least one image file to import.');
  for (const f of files) if (!existsSync(f)) throw new Error(`File not found: ${f}`);
  const dir = join(rawDir, assetId);
  mkdirSync(dir, { recursive: true });
  const created: string[] = [];
  for (const file of files) {
    const variant = nextVariant(readdirSync(dir));
    await sharp(file)
      .png()
      .toFile(join(dir, `${variant}.png`));
    writeFileSync(
      join(dir, `${variant}.json`),
      JSON.stringify(
        {
          asset: assetId,
          variant,
          source: 'manual (Gemini web app)',
          importedFrom: basename(file),
          importedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
    created.push(variant);
  }
  return created;
}
