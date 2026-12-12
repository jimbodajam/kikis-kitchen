# Art pipeline (Nano Banana 3)

Sprites are generated with Google's `gemini-nano-banana-3`, which returns transparent PNGs
directly. Everything is driven by [`scripts/art/manifest.ts`](../scripts/art/manifest.ts): the
written style guide, the camera, and one entry per asset (subject, aspect ratio, final size).

## One-time setup

1. Get a Gemini API key from Google AI Studio.
2. Put it in a file called `.env.local` in the project root (git-ignored):

   ```
   GEMINI_API_KEY=your-key-here
   ```

   Or set `GEMINI_API_KEY` as an environment variable. The scripts never print it.

3. For the hero (the server character): put 2–4 clear photos of her face and hair in
   `art/reference/private/hero/` (`.jpg`, `.png` or `.webp`). This folder is **git-ignored**:
   the photos never go to GitHub. They are only sent to Google's API with hero requests.

> The processed hero sprites in `public/assets/sprites/` **are** committed and deployed, so
> they'll be visible on the public GitHub Pages site once the game uses them.

## Workflow

**Step 1: lock the style with the probe set.**

```powershell
npm run art:gen -- --group probe --variants 4 --dry-run
```

```powershell
npm run art:gen -- --group probe --variants 4
```

The first command only prints the prompts and a cost estimate. The second calls the API
(about $0.13 per image at list price) and writes `art/raw/<id>/v01.png`, `v02.png`, and so on.

**Step 2: review.** Open `art/raw/gallery.html` in a browser. Each variant is shown on a
checkerboard (to check transparency), on the cafe floor colour, and at in-game size. Click your
favourites, then copy the JSON into `art/picks.json`, or just tell Claude which ones you like.

**Step 3: process and promote.**

```powershell
npm run art:process -- --promote
```

This trims and resizes each pick into `public/assets/sprites/<id>.png` (plus `index.json`).
`--promote` also copies the picked non-hero probes into `art/reference/style/`. From then on
they're attached to every request as style references, so the rest of the set matches them.

**Step 4: generate the rest.**

```powershell
npm run art:gen -- --all --variants 2
```

Existing variants are skipped (`--force` regenerates them). Repeat steps 2–3.

## Free route: the Gemini web app

The web app is free and great for exploring the style by conversation ("warmer", "thicker
lines", "more like her"). It can't produce transparency, so we ask for a flat green backdrop
that `art:process` keys out, including removing green spill from the outline.

1. Print a ready-to-paste prompt, plus which reference images to upload with it:

   ```powershell
   npm run art:prompt -- hero-idle
   ```

   (`--group probe` or `--all` for several; `--bg magenta` or `--bg white` if green clashes.)

2. Paste it into the web app, upload the listed images, and download the results you like.
3. Bring them into the pipeline as the next variants (`v01`, `v02`, and so on):

   ```powershell
   npm run art:import -- hero-idle "C:\Users\you\Downloads\image.png"
   ```

4. Review, pick and process exactly as above. Imported and API images mix freely.

Check whether your downloads carry a visible watermark: the web app may add one on free plans.

## Commands

| Command                                                                                    | What it does                                |
| ------------------------------------------------------------------------------------------ | ------------------------------------------- |
| `npm run art:gen -- <ids...> \| --group <g> \| --all [--variants N] [--dry-run] [--force]` | Generate variants                           |
| `npm run art:gallery`                                                                      | Rebuild `art/raw/gallery.html`              |
| `npm run art:process [-- --promote]`                                                       | Picks → game sprites (and style references) |
| `npm run art:prompt -- <ids...> \| --group <g> \| --all [--bg green\|magenta\|white]`      | Print a copy-paste prompt for the web app   |
| `npm run art:import -- <id> "<file>" [more...]`                                            | Import downloaded images as new variants    |

Groups: `probe`, `furniture`, `food`, `customer`, `hero`, `ui`.

## Folders

| Path                          | In git? | Contents                                                         |
| ----------------------------- | ------- | ---------------------------------------------------------------- |
| `art/raw/`                    | no      | Every generated variant, with a JSON sidecar of the exact prompt |
| `art/reference/private/hero/` | no      | Photos of her, used for likeness only                            |
| `art/reference/style/`        | yes     | Approved sprites used as style references                        |
| `art/picks.json`              | yes     | Which variant was chosen for each asset                          |
| `public/assets/sprites/`      | yes     | Final game sprites                                               |

The style guide is written in words, based on reference images the user shared. Those
reference images came from existing games and are deliberately **not** sent to the model. Our
own approved sprites become the visual references instead. Every image carries Google's
invisible SynthID watermark.
