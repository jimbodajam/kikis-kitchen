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

// ------------------------------------------------------------------------ one shared scale
//
// Every sprite is sized from the height of a standing person, so people, furniture and
// props all match. Proportions are a little stylized (furniture slightly small, people
// slightly big) so the people stay readable, but they come from one place.

/** On-screen height of a standing person (customers and the server). */
export const PERSON_H = 150;

/** Display heights relative to a person, by sprite. */
export const ART_HEIGHT = {
  door: 1.15 * PERSON_H,
  counter: 1.1 * PERSON_H,
  'dish-tub': 0.5 * PERSON_H,
} as const;

/** Floor planks: shown at this fraction of their stored size. */
export const FLOOR_TILE_SCALE = 0.3;

/** A seated person (sitting pose sprite), head to feet, relative to standing height. */
export const SIT_H = 0.74 * PERSON_H;
/** Point of a sitting sprite (facing right) that sits on the chair seat: the hips. */
export const SIT_HIPS = { x: 0.42, y: 0.6 } as const;

/** Without a sitting pose, seated customers show head to hips: this top fraction. */
export const SEATED_SHOW = 0.55;

/**
 * Table sprites, measured from the images (fractions of the sprite's width and height):
 * `top` is the centre of the table top, which sits at the table's layout position, and
 * `seats` are the chair seats, in seat order. `height` makes a chair back about 55% of a
 * person's height.
 */
export const TABLE_ART = {
  2: {
    id: 'table-2',
    height: 0.55 * PERSON_H,
    top: 0.15,
    seats: [
      [0.15, 0.52],
      [0.85, 0.52],
    ],
  },
  4: {
    id: 'table-4',
    height: (0.55 / 0.88) * PERSON_H,
    top: 0.25,
    seats: [
      [0.18, 0.37],
      [0.82, 0.37],
      [0.12, 0.55],
      [0.88, 0.55],
    ],
  },
} as const;

export function tableArtSpec(capacity: number): (typeof TABLE_ART)[2 | 4] {
  return TABLE_ART[capacity <= 2 ? 2 : 4];
}

/** Display size of an art texture scaled to a height. */
export function artSize(
  scene: Phaser.Scene,
  key: string,
  height: number,
): { w: number; h: number; scale: number } {
  const src = scene.textures.get(key).getSourceImage();
  const scale = height / src.height;
  return { w: src.width * scale, h: height, scale };
}

/** Chair seats relative to the table position, when the table is drawn with art. */
export function seatOffsets(
  scene: Phaser.Scene,
  capacity: number,
): { x: number; y: number }[] | null {
  const spec = tableArtSpec(capacity);
  const key = art(scene, spec.id);
  if (!key) return null;
  const { w, h } = artSize(scene, key, spec.height);
  return spec.seats.map(([fx, fy]) => ({ x: (fx - 0.5) * w, y: (fy - spec.top) * h }));
}

/** Where members of a standing party go (a single row, so parties don't overlap in line). */
export function standingOffsets(size: number): { x: number; y: number }[] {
  return Array.from({ length: size }, (_, i) => ({ x: (i - (size - 1) / 2) * 30, y: 0 }));
}
