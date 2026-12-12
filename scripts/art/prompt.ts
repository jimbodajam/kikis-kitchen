import {
  type ArtAsset,
  SCENE_RULES,
  SPRITE_RULES,
  STYLE_GUIDE,
  TILE_RULES,
  VIEW_TEXT,
} from './manifest';

/**
 * What goes behind a sprite. The API returns real transparency. The free web app can't, so
 * for manual generation we ask for a flat colour that art:process keys out from the edges.
 * Green by default: nothing in the cafe palette is close to pure #00FF00.
 */
export type Backdrop = 'transparent' | 'green' | 'magenta' | 'white';

export const BACKDROPS: Backdrop[] = ['transparent', 'green', 'magenta', 'white'];

export const BACKDROP_TEXT: Record<Backdrop, string> = {
  transparent: 'Use a fully transparent background.',
  green:
    'Place the subject on a perfectly flat, solid pure green background (#00FF00): one uniform ' +
    'colour, no gradient, no texture, no shadow on the background. Do not use that green ' +
    'anywhere in the subject itself.',
  magenta:
    'Place the subject on a perfectly flat, solid pure magenta background (#FF00FF): one uniform ' +
    'colour, no gradient, no texture, no shadow on the background. Do not use that magenta ' +
    'anywhere in the subject itself.',
  white:
    'Place the subject on a perfectly flat, solid pure white background (#FFFFFF): one uniform ' +
    'colour, no gradient, no texture, no shadow on the background.',
};

export interface PromptOptions {
  /** Style reference sprites will be attached (API) or uploaded (web app). */
  hasStyleRefs: boolean;
  /** The approved hero sprite will be attached (API) or uploaded (web app). */
  hasCharacterRef?: boolean;
  /** Default: transparent (API). Ignored for opaque tiles. */
  backdrop?: Backdrop;
}

/** Full text prompt for an asset. Pure, so it is unit tested. */
export function buildPrompt(asset: ArtAsset, opts: PromptOptions): string {
  const parts = [STYLE_GUIDE];
  if (opts.hasStyleRefs && asset.refs.includes('style')) {
    parts.push(
      'Match the art style, line weight, shading and palette of the attached style reference ' +
        'sprites exactly, so this asset looks like part of the same game. Do not copy their subjects.',
    );
  }
  if (opts.hasCharacterRef && asset.refs.includes('character')) {
    parts.push(
      'The attached character reference sprite shows this exact character. Draw exactly the same ' +
        'person: the same face, hair, eye colour, clothes and colours, now in the pose described.',
    );
  }
  parts.push(VIEW_TEXT[asset.view]);
  parts.push(`Subject: ${asset.subject}`);
  if (asset.view === 'scene') {
    parts.push(SCENE_RULES);
  } else if (asset.opaque || asset.view === 'tile') {
    parts.push(TILE_RULES);
  } else {
    parts.push(`${SPRITE_RULES} ${BACKDROP_TEXT[opts.backdrop ?? 'transparent']}`);
  }
  return parts.join('\n\n');
}
