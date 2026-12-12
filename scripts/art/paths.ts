import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ART = join(ROOT, 'art');
/** Generated variants (git-ignored). art/raw/<assetId>/vNN.png + vNN.json */
export const RAW = join(ART, 'raw');
/** Approved sprites used as style references for later generations (committed). */
export const STYLE_REFS = join(ART, 'reference', 'style');
/** Private photos of the real person the hero is based on (git-ignored, never published). */
export const HERO_REFS = join(ART, 'reference', 'private', 'hero');
/** Which variant was picked for each asset (committed). */
export const PICKS = join(ART, 'picks.json');
/** Final, processed sprites the game loads (committed, deployed). */
export const SPRITES = join(ROOT, 'public', 'assets', 'sprites');
export const ENV_LOCAL = join(ROOT, '.env.local');
