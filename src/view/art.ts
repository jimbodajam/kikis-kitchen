import type Phaser from 'phaser';

/**
 * Generated sprites (public/assets/sprites, made by scripts/art). Each renderer asks for a
 * sprite by asset id and falls back to its greybox drawing when that sprite doesn't exist
 * yet, so art can arrive a few assets at a time. `?art=0` forces the greybox everywhere.
 *
 * Sprite files are stored at twice their in-game size, so they stay crisp when scaled.
 */
const INDEX_KEY = 'sprite-index';
const DIR = 'assets/sprites/';

export const artKey = (id: string): string => `art:${id}`;

/** Ids of the generated customers, in a stable order (empty when there are none). */
let customerIds: string[] = [];

export function artEnabled(search = window.location.search): boolean {
  return new URLSearchParams(search).get('art') !== '0';
}

/** Queue the sprite index, then every sprite it lists. Call from a scene's preload(). */
export function queueArt(scene: Phaser.Scene): void {
  if (!artEnabled()) return;
  scene.load.json(INDEX_KEY, `${DIR}index.json`);
  scene.load.once(
    `filecomplete-json-${INDEX_KEY}`,
    (_key: string, _type: string, data: Record<string, unknown>) => {
      const ids = Object.keys(data ?? {});
      for (const id of ids) scene.load.image(artKey(id), `${DIR}${id}.png`);
      customerIds = ids.filter((id) => id.startsWith('customer-')).sort();
    },
  );
}

/** Texture key for an asset id, or null when that sprite isn't available. */
export function art(scene: Phaser.Scene, id: string): string | null {
  const key = artKey(id);
  return artEnabled() && scene.textures.exists(key) ? key : null;
}

/** Customer sprites of a type ('regular' | 'hurried'), falling back to any customer. */
export function customerArt(scene: Phaser.Scene, type: string): string[] {
  const loaded = customerIds.filter((id) => art(scene, id));
  const ofType = loaded.filter((id) => id.startsWith(`customer-${type}-`));
  return (ofType.length ? ofType : loaded).map(artKey);
}
