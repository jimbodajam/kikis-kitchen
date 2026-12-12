/**
 * Generate sprite variants with Nano Banana 3.
 *
 *   npm run art:gen -- --group probe --variants 4 --dry-run   (prints prompts + cost, no API)
 *   npm run art:gen -- --group probe --variants 4
 *   npm run art:gen -- table-4 counter --variants 2
 *
 * Writes art/raw/<id>/vNN.png plus vNN.json (prompt, model, refs used), skipping variants that
 * already exist unless --force. Then rebuilds the review gallery (art/raw/gallery.html).
 * The API key comes from GEMINI_API_KEY or .env.local, and is never printed.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { estimateCost, parseGenArgs } from './args';
import { loadApiKey } from './env';
import { writeGallery } from './gallery';
import { type ArtAsset, MODEL, type RefSet, characterBase } from './manifest';
import { CHARACTER_REFS, ENV_LOCAL, RAW, STYLE_REFS } from './paths';
import { buildPrompt } from './prompt';

interface RefImage {
  file: string;
  mime: string;
  data: string;
}

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function loadRefs(dir: string, max: number): RefImage[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => MIME[extname(f).toLowerCase()])
    .sort()
    .slice(0, max)
    .map((f) => ({
      file: f,
      mime: MIME[extname(f).toLowerCase()]!,
      data: readFileSync(join(dir, f)).toString('base64'),
    }));
}

/** Nano Banana 3 takes up to 10 object/style images and 4 character images. */
const REF_LIMIT: Record<RefSet, number> = { style: 6, character: 2 };

function variantName(n: number): string {
  return `v${String(n).padStart(2, '0')}`;
}

async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  let delay = 4000;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|timeout/i.test(msg);
      if (!retryable || attempt >= 4) throw err;
      console.warn(`  ${label}: ${msg.slice(0, 120)} (retrying in ${delay / 1000}s)`);
      await new Promise((r) => setTimeout(r, delay));
      delay *= 2;
    }
  }
}

async function main(): Promise<void> {
  const args = parseGenArgs(process.argv.slice(2));
  const style = loadRefs(STYLE_REFS, REF_LIMIT.style);
  const characters = loadRefs(CHARACTER_REFS, 99);
  /** Reference images for one asset: the style set, plus its own base character. */
  const refsFor = (asset: ArtAsset): Record<RefSet, RefImage[]> => ({
    style,
    character: characters.filter((r) => r.file === `${characterBase(asset)}.png`),
  });

  const jobs: { asset: ArtAsset; variant: string }[] = [];
  for (const asset of args.assets) {
    if (asset.refs.includes('character') && refsFor(asset).character.length === 0) {
      console.warn(
        `! ${asset.id}: skipped until ${characterBase(asset)} is picked and promoted (npm run art:process -- --promote)`,
      );
      continue;
    }
    for (let n = 1; n <= args.variants; n++) {
      const variant = variantName(n);
      if (!args.force && existsSync(join(RAW, asset.id, `${variant}.png`))) continue;
      jobs.push({ asset, variant });
    }
  }

  const assetsInJobs = [...new Set(jobs.map((j) => j.asset))];
  console.log(
    `${jobs.length} image(s) to generate for ${assetsInJobs.length} asset(s); ` +
      `style refs: ${style.length}, character refs: ${characters.length}; ` +
      `estimated cost ~$${estimateCost(jobs.map((j) => j.asset)).toFixed(2)} (list-price estimate)`,
  );

  if (args.dryRun) {
    for (const asset of assetsInJobs) {
      console.log(`\n=== ${asset.id} (${asset.aspect}, ${asset.size}) ===`);
      console.log(
        buildPrompt(asset, {
          hasStyleRefs: style.length > 0,
          hasCharacterRef: refsFor(asset).character.length > 0,
        }),
      );
    }
    console.log('\nDry run: nothing was sent to the API.');
    return;
  }
  if (jobs.length === 0) {
    writeGallery();
    console.log('Nothing to do (use --force to regenerate). Gallery refreshed.');
    return;
  }

  const apiKey = loadApiKey(ENV_LOCAL);
  if (!apiKey) {
    throw new Error('No GEMINI_API_KEY in the environment or .env.local (see art/README.md).');
  }
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta', timeout: 180_000 } });

  let done = 0;
  let failed = 0;
  // Two requests at a time: polite to rate limits, still reasonably quick.
  const queue = [...jobs];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { asset, variant } = job;
      const label = `${asset.id}/${variant}`;
      const refs = refsFor(asset);
      const used = asset.refs.flatMap((set) => refs[set].map((r) => ({ set, ...r })));
      const prompt = buildPrompt(asset, {
        hasStyleRefs: style.length > 0,
        hasCharacterRef: refs.character.length > 0,
      });
      try {
        const interaction = await withRetry(
          () =>
            ai.interactions.create({
              model: MODEL,
              input: [
                { type: 'text', text: prompt },
                ...used.map((r) => ({ type: 'image' as const, data: r.data, mime_type: r.mime })),
              ],
              response_format: {
                type: 'image',
                background: asset.opaque ? 'opaque' : 'transparent',
                mime_type: 'image/png',
                image_size: asset.size,
                aspect_ratio: asset.aspect,
              },
            }),
          label,
        );
        const data = interaction.output_image?.data;
        if (!data) throw new Error('no image in response');
        const dir = join(RAW, asset.id);
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, `${variant}.png`), Buffer.from(data, 'base64'));
        writeFileSync(
          join(dir, `${variant}.json`),
          JSON.stringify(
            {
              asset: asset.id,
              variant,
              model: MODEL,
              createdAt: new Date().toISOString(),
              refs: used.map((r) => `${r.set}/${r.file}`),
              prompt,
            },
            null,
            2,
          ),
        );
        done++;
        console.log(`  ok   ${label}`);
      } catch (err) {
        failed++;
        console.error(`  FAIL ${label}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };
  await Promise.all([worker(), worker()]);
  writeGallery();
  console.log(`\nDone: ${done} generated, ${failed} failed. Review: art/raw/gallery.html`);
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
