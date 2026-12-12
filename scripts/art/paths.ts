import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ART = join(ROOT, 'art');
/** Generated variants (git-ignored). art/raw/<assetId>/vNN.png + vNN.json */
export const RAW = join(ART, 'raw');
/** Approved sprites used as style references for later generations (committed). */
export const STYLE_REFS = join(ART, 'reference', 'style');
/** The approved hero-idle sprite, attached to every other hero pose (committed). */
export const CHARACTER_REFS = join(ART, 'reference', 'character');
/** Which variant was picked for each asset (committed). */
export const PICKS = join(ART, 'picks.json');
/** Final, processed sprites the game loads (committed, deployed). */
export const SPRITES = join(ROOT, 'public', 'assets', 'sprites');
export const ENV_LOCAL = join(ROOT, '.env.local');
