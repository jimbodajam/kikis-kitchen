/**
 * Every generated art asset, in one place. The style guide is written in words (derived from
 * the user's reference images, which are NOT sent to the model: they come from existing
 * games). Once we approve our own "probe" sprites, they become the style reference images.
 *
 * Sizes: `fit` is the final PNG box in pixels (about 2x the logical in-game size, so sprites
 * stay crisp when the canvas is scaled up). The image is trimmed, then scaled to fit inside.
 */

export type AspectRatio = '1:1' | '2:3' | '3:2' | '3:4' | '4:3' | '9:16' | '16:9';
export type ImageSize = '1K' | '2K';
export type View = 'top34' | 'portrait' | 'icon' | 'tile';
/**
 * Which reference image sets to attach to the request:
 * - style: approved sprites (art/reference/style/) so new assets match the look;
 * - character: the approved hero-idle sprite (art/reference/character/) so every pose of the
 *   server is the same character.
 */
export type RefSet = 'style' | 'character';
export type Group = 'probe' | 'furniture' | 'food' | 'customer' | 'hero' | 'ui';

export interface ArtAsset {
  id: string;
  group: Group;
  /** What to draw. The style guide, camera and sprite rules are added automatically. */
  subject: string;
  view: View;
  aspect: AspectRatio;
  size: ImageSize;
  fit: { w: number; h: number };
  refs: RefSet[];
  /** Opaque output (e.g. floor tiles). Default: transparent sprite. */
  opaque?: boolean;
}

export const MODEL = 'gemini-nano-banana-3';

export const STYLE_GUIDE = [
  'Art style: a polished Western cartoon illustration in the manner of a modern visual-novel',
  'character sprite. Clean dark-brown ink outlines with varied line weight: heavier on the outer',
  'silhouette, thinner for inner details. Cel shading softened with smooth painterly gradients, a',
  'subtle warm rim light, and glossy highlights on hair, eyes and ceramics. A warm, rich but',
  'slightly muted palette with cozy cafe colours: honey wood, cream, terracotta, sage green,',
  'dusty plum. Expressive, friendly faces with almond-shaped eyes and defined brows. Characters',
  'have slightly stylized proportions, with a somewhat larger head and hands than realistic, so',
  'they read clearly at small sizes. Not photorealistic, not a 3D render, not pixel art, not chibi.',
].join(' ');

export const VIEW_TEXT: Record<View, string> = {
  top34:
    'Camera: straight-on three-quarter top-down view, as in a classic cozy restaurant management ' +
    'game. The camera faces the scene head-on and looks down at about 45 degrees, so table tops ' +
    'and people’s faces are both visible. NOT isometric and NOT diagonal: furniture is square to ' +
    'the screen, with its front edge running perfectly horizontal and its sides vertical. People ' +
    'face the viewer unless the subject says otherwise. Soft, consistent light from the top-left.',
  portrait: 'Camera: a straight-on, waist-up character portrait at eye level.',
  icon: 'A simple game UI icon, front view, with a bold, instantly readable silhouette.',
  tile: 'A straight top-down, seamlessly tileable texture that fills the whole image edge to edge.',
};

export const SPRITE_RULES =
  'Output exactly one isolated game sprite of a single subject, centered and fully in frame with ' +
  'a small margin. No scenery, no floor, no walls, no text, ' +
  'no letters, no numbers, no watermark, no border, no frame. At most a very soft, small contact ' +
  'shadow directly beneath the subject.';

export const TILE_RULES =
  'Output only the texture. No objects, no text, no vignette, no border. Edges must tile seamlessly.';

/** The server: an original character (not based on any real person). */
export const HERO_DESCRIPTION =
  'The cafe server: an adorably cute, sweet young woman with wavy golden-blonde hair tied in a ' +
  'loose ponytail with a few soft strands framing her face, big bright blue eyes, rosy cheeks, ' +
  'a light dusting of freckles and a warm, cheerful smile. She wears a cozy cafe outfit: a ' +
  'sage-green apron over a cream top, with a small heart-shaped pin on the apron.';

const hero = (subject: string) => `${HERO_DESCRIPTION} ${subject}`;

/** Small set used to lock the style before generating everything else. */
const PROBES: ArtAsset[] = [
  {
    id: 'table-2',
    group: 'probe',
    subject:
      'A small square wooden cafe table for two, honey-coloured wood, seen straight-on. One ' +
      'matching wooden chair on the left side and one on the right side, both side-on to the ' +
      'viewer and facing in towards the table. The table top is empty.',
    view: 'top34',
    aspect: '4:3',
    size: '1K',
    fit: { w: 300, h: 220 },
    refs: ['style'],
  },
  {
    id: 'customer-regular-1',
    group: 'probe',
    subject:
      'A friendly young woman customer with curly auburn hair, a mustard cardigan and jeans, ' +
      'standing and waiting patiently, holding a small handbag. Full body visible.',
    view: 'top34',
    aspect: '2:3',
    size: '1K',
    fit: { w: 120, h: 180 },
    refs: ['style'],
  },
  {
    id: 'plate-meal-1',
    group: 'probe',
    subject: 'A round cream ceramic plate with a steaming bowl of pasta and a sprig of basil.',
    view: 'top34',
    aspect: '1:1',
    size: '1K',
    fit: { w: 96, h: 96 },
    refs: ['style'],
  },
  {
    id: 'hero-idle',
    group: 'probe',
    subject: hero('Standing, relaxed and smiling, hands clasped in front. Full body visible.'),
    view: 'top34',
    aspect: '2:3',
    size: '1K',
    fit: { w: 140, h: 210 },
    // This one defines her look; once picked it becomes the character reference.
    refs: ['style'],
  },
];

/** Generated after hero-idle is approved and promoted, so she stays the same character. */
const HERO_POSES: ArtAsset[] = [
  {
    id: 'hero-portrait',
    group: 'hero',
    subject: hero('A warm, confident smile, one hand giving a little wave.'),
    view: 'portrait',
    aspect: '3:4',
    size: '2K',
    fit: { w: 600, h: 800 },
    refs: ['style', 'character'],
  },
];

const customer = (id: string, subject: string): ArtAsset => ({
  id,
  group: 'customer',
  subject: subject + ' Standing and waiting. Full body visible.',
  view: 'top34',
  aspect: '2:3',
  size: '1K',
  fit: { w: 120, h: 180 },
  refs: ['style'],
});

const food = (id: string, subject: string): ArtAsset => ({
  id,
  group: 'food',
  subject,
  view: 'top34',
  aspect: '1:1',
  size: '1K',
  fit: { w: 96, h: 96 },
  refs: ['style'],
});

const icon = (id: string, subject: string): ArtAsset => ({
  id,
  group: 'ui',
  subject,
  view: 'icon',
  aspect: '1:1',
  size: '1K',
  fit: { w: 72, h: 72 },
  refs: ['style'],
});

/** Everything else, generated with the approved probes attached as style references. */
const FULL_SET: ArtAsset[] = [
  {
    id: 'table-4',
    group: 'furniture',
    subject:
      'A rectangular wooden cafe table for four, honey-coloured wood, seen straight-on, wider ' +
      'than it is deep. Two matching wooden chairs on the left side and two on the right side, ' +
      'side-on to the viewer and facing in towards the table. The table top is empty.',
    view: 'top34',
    aspect: '16:9',
    size: '1K',
    fit: { w: 400, h: 240 },
    refs: ['style'],
  },
  {
    id: 'counter',
    group: 'furniture',
    subject:
      'A cozy cafe kitchen pass counter with a small four-burner stove on top, copper pots, and ' +
      'a clear empty shelf area where finished plates are placed.',
    view: 'top34',
    aspect: '16:9',
    size: '1K',
    fit: { w: 440, h: 250 },
    refs: ['style'],
  },
  {
    id: 'dish-tub',
    group: 'furniture',
    subject: 'A pale blue plastic washing-up tub full of soapy water and bubbles.',
    view: 'top34',
    aspect: '4:3',
    size: '1K',
    fit: { w: 260, h: 210 },
    refs: ['style'],
  },
  {
    id: 'door',
    group: 'furniture',
    subject: 'A wooden cafe front door with a round window and a small brass bell, closed.',
    view: 'top34',
    aspect: '3:4',
    size: '1K',
    fit: { w: 180, h: 220 },
    refs: ['style'],
  },
  {
    id: 'floor',
    group: 'furniture',
    subject: 'Warm honey-coloured wooden floorboards for a cozy cafe.',
    view: 'tile',
    aspect: '1:1',
    size: '1K',
    fit: { w: 512, h: 512 },
    refs: ['style'],
    opaque: true,
  },
  customer(
    'customer-regular-2',
    'A cheerful older man customer with a grey beard, flat cap and a knitted sweater.',
  ),
  customer(
    'customer-regular-3',
    'A young man customer with short black hair, round glasses, a denim jacket and a tote bag.',
  ),
  customer(
    'customer-regular-4',
    'A smiling woman customer in her forties with a sleek bob haircut and a terracotta coat.',
  ),
  customer(
    'customer-hurried-1',
    'A hurried businesswoman customer in a navy suit, glancing at her wristwatch impatiently.',
  ),
  customer(
    'customer-hurried-2',
    'A hurried young man customer in a hoodie, holding a phone and tapping his foot.',
  ),
  food('plate-meal-2', 'A round cream ceramic plate with a stack of fluffy pancakes and berries.'),
  food('plate-meal-3', 'A round cream ceramic plate with a toasted sandwich and a small salad.'),
  food('dishes-dirty', 'A small stack of used plates with crumbs, a fork and a crumpled napkin.'),
  {
    id: 'hero-carry',
    group: 'hero',
    subject: hero('Walking briskly, carrying a plate of food in each hand. Full body visible.'),
    view: 'top34',
    aspect: '2:3',
    size: '1K',
    fit: { w: 140, h: 210 },
    refs: ['style', 'character'],
  },
  {
    id: 'hero-notepad',
    group: 'hero',
    subject: hero('Standing, writing on a small order notepad with a pencil. Full body visible.'),
    view: 'top34',
    aspect: '2:3',
    size: '1K',
    fit: { w: 140, h: 210 },
    refs: ['style', 'character'],
  },
  icon('icon-heart', 'A plump glossy pink heart.'),
  icon('icon-coin', 'A shiny gold coin.'),
  icon('icon-notepad', 'A small order notepad with a pencil.'),
];

export const ASSETS: readonly ArtAsset[] = [...PROBES, ...HERO_POSES, ...FULL_SET];

export function findAsset(id: string): ArtAsset | undefined {
  return ASSETS.find((a) => a.id === id);
}
