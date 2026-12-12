import { type ArtAsset, SPRITE_RULES, STYLE_GUIDE, TILE_RULES, VIEW_TEXT } from './manifest';

/** Full text prompt for an asset. Pure, so it is unit tested. */
export function buildPrompt(asset: ArtAsset, opts: { hasStyleRefs: boolean }): string {
  const parts = [STYLE_GUIDE];
  if (opts.hasStyleRefs && asset.refs.includes('style')) {
    parts.push(
      'Match the art style, line weight, shading and palette of the attached style reference ' +
        'sprites exactly, so this asset looks like part of the same game. Do not copy their subjects.',
    );
  }
  if (asset.refs.includes('hero')) {
    parts.push(
      'The attached character reference photos show the real person the server character is ' +
        'based on. Use them only for her likeness; draw her entirely in the art style.',
    );
  }
  parts.push(VIEW_TEXT[asset.view]);
  parts.push(`Subject: ${asset.subject}`);
  parts.push(asset.opaque || asset.view === 'tile' ? TILE_RULES : SPRITE_RULES);
  return parts.join('\n\n');
}
