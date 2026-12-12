import { ASSETS, type ArtAsset, type Group } from './manifest';

export interface GenArgs {
  assets: ArtAsset[];
  variants: number;
  dryRun: boolean;
  force: boolean;
}

const GROUPS: Group[] = ['probe', 'room', 'furniture', 'food', 'customer', 'sit', 'hero', 'ui'];

/**
 * art:gen [ids...] [--group <g>|--all] [--variants N] [--dry-run] [--force]
 * Pure: throws with a helpful message on bad input.
 */
export function parseGenArgs(argv: string[], all: readonly ArtAsset[] = ASSETS): GenArgs {
  const ids: string[] = [];
  const groups: Group[] = [];
  let variants = 2;
  let dryRun = false;
  let force = false;
  let everything = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--dry-run') dryRun = true;
    else if (a === '--force') force = true;
    else if (a === '--all') everything = true;
    else if (a === '--group') {
      const g = argv[++i] as Group | undefined;
      if (!g || !GROUPS.includes(g))
        throw new Error(`--group must be one of: ${GROUPS.join(', ')}`);
      groups.push(g);
    } else if (a === '--variants') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1 || n > 8) throw new Error('--variants must be 1..8');
      variants = n;
    } else if (a.startsWith('--')) throw new Error(`Unknown option ${a}`);
    else ids.push(a);
  }
  for (const id of ids) {
    if (!all.some((x) => x.id === id)) throw new Error(`Unknown asset id "${id}"`);
  }
  const assets = all.filter((x) => everything || ids.includes(x.id) || groups.includes(x.group));
  if (assets.length === 0) {
    throw new Error('Nothing selected. Pass asset ids, --group <name>, or --all.');
  }
  return { assets, variants, dryRun, force };
}

/** Approximate list price per generated image (USD). Estimates only; check Google's pricing. */
export const EST_PRICE: Record<ArtAsset['size'], number> = { '1K': 0.134, '2K': 0.134 };

/** Estimated USD for a list of images to generate (one entry per image). */
export function estimateCost(images: readonly Pick<ArtAsset, 'size'>[]): number {
  return images.reduce((sum, a) => sum + EST_PRICE[a.size], 0);
}
