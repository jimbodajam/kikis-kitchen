# Art plan: from "sprites on a floor" to a cozy illustrated cafe

The first art pass (props and standing people on a tiled floor) proved the style and the
pipeline, but didn't look like a finished game. Three things make games in this genre look
good, and this plan adds them in order of impact.

## 1. A painted room (biggest win)

One illustrated background, `room` (16:9, 2560x1440), shows the whole cafe: a back wall with
windows, pendant lights and plants along the top, a tiled kitchen corner on the right, a warm
wooden floor, and a queue rug on the left. It is **empty** where the tables, counter and tub go.
Those stay separate sprites, so gameplay positions stay under our control.

- The view draws `room` as the backdrop when it exists. Otherwise it falls back to the tiled
  floor, then to the greybox.

## 2. A closer camera, bigger people

All sizes come from one number, `PERSON_H`, in `src/view/art.ts`. It goes up from 120 to about
150px, so characters read clearly. Line parties overlap slightly front to back, like a real
queue seen from above. Hearts sit beside each party.

## 3. Poses

Each pose is a still image generated with the base character attached as a reference, so the
person stays the same.

| Pose                                | Used when                                      | Notes                         |
| ----------------------------------- | ---------------------------------------------- | ----------------------------- |
| `customer-*-sit`                    | seated at a table                              | faces right, mirrored for the right-hand chairs |
| `hero-walk-1`, `hero-walk-2`        | server moving, hands empty                     | alternated as a 2-frame walk  |
| `hero-carry`                        | server holding food                            |                               |
| `hero-dishes`                       | server holding dirty dishes                    |                               |
| `hero-notepad`                      | server standing at a table that's ordering     |                               |
| `hero-portrait`                     | intro card and summary screen                  | large                         |

Walk cycles from an image model can jitter between frames, so 2 frames plus a step bob and lean
is the target. If they look wrong, the server walks with her idle pose and the bob alone.

## 4. Polish (after 1–3 look right)

- Food on the plates (on tables, in hands, on the pass) using the `plate-meal-*` sprites.
- UI restyle: bubbles, hearts, buttons and icons to match the art.
- Little effects: coin and heart pops, steam, soft shadows.

## Generation order

The free Gemini web app has a daily image limit (about 12–15 images). Each batch is
prioritised so every day's images land on screen:

1. `room` (2 variants), then the sitting poses for the 3 picked customers.
2. Server poses: walk ×2, carry, dishes, notepad.
3. The remaining customers (regular-4, hurried ×2), their sitting poses, food and icons.

Every new pose uses `refs: ['style', 'self']` (or `character` for the server), so the agent
uploads that character's picked image with the prompt.
