/**
 * Review page for generated variants: art/raw/gallery.html (open it in a browser).
 * Each asset shows its variants on a checkerboard (to see transparency), on the cafe floor
 * colour, and at in-game size. Click a variant to pick it; the page builds the picks JSON
 * for you to copy into art/picks.json (or tell Claude which ones you like).
 *
 *   npm run art:gallery
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ASSETS, type ArtAsset } from './manifest';
import { readPicks, type Picks } from './picks';
import { RAW } from './paths';

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export interface GalleryEntry {
  asset: ArtAsset;
  variants: string[];
}

/** Pure HTML builder (tested). Image paths are relative to art/raw/. */
export function renderGallery(entries: GalleryEntry[], picks: Picks): string {
  const sections = entries
    .map(({ asset, variants }) => {
      const cards = variants
        .map((v) => {
          const src = `${asset.id}/${v}.png`;
          const picked = picks[asset.id] === v ? ' picked' : '';
          return `<label class="card${picked}">
  <input type="radio" name="${esc(asset.id)}" value="${v}"${picked ? ' checked' : ''}>
  <div class="row">
    <div class="bg checker"><img src="${src}" alt=""></div>
    <div class="bg floor"><img src="${src}" alt=""></div>
  </div>
  <div class="ingame floor"><img src="${src}" style="max-width:${asset.fit.w / 2}px;max-height:${asset.fit.h / 2}px" alt=""></div>
  <div class="name">${v}</div>
</label>`;
        })
        .join('\n');
      return `<section data-id="${esc(asset.id)}">
<h2>${esc(asset.id)} <small>${esc(asset.group)} · ${asset.aspect} · in game ≈ ${asset.fit.w / 2}×${asset.fit.h / 2}px</small></h2>
<p>${esc(asset.subject)}</p>
<div class="cards">${cards || '<em>No variants yet.</em>'}</div>
</section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Kiki's Kitchen art review</title>
<style>
body{font-family:system-ui,sans-serif;background:#fdf1e4;color:#4a2b3a;margin:24px}
h1{margin:0 0 4px}h2{margin:28px 0 4px}small{color:#9a7686;font-weight:normal}
p{margin:0 0 10px;color:#6e4d5c;max-width:900px}
.cards{display:flex;flex-wrap:wrap;gap:14px}
.card{background:#fff;border:3px solid transparent;border-radius:14px;padding:8px;cursor:pointer}
.card:has(input:checked){border-color:#3f8f68}.card input{display:none}
.row{display:flex;gap:6px}.bg{width:200px;height:200px;display:flex;align-items:center;justify-content:center;border-radius:8px}
.bg img{max-width:100%;max-height:100%}
.checker{background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/20px 20px}
.floor{background:#f3e2c9}
.ingame{margin-top:6px;height:120px;display:flex;align-items:center;justify-content:center;border-radius:8px}
.name{text-align:center;font-weight:600;margin-top:4px}
#out{position:sticky;top:0;background:#fdf1e4;padding:8px 0;z-index:1}
textarea{width:100%;max-width:600px;height:90px;font-family:monospace}
</style></head><body>
<h1>Kiki's Kitchen art review</h1>
<div id="out">Picks (copy into <code>art/picks.json</code>, or tell Claude which you like):<br>
<textarea id="picks" readonly></textarea><br><button id="copy">Copy</button></div>
${sections}
<script>
const initial = ${JSON.stringify(picks)};
function update(){
  const picks = {...initial};
  document.querySelectorAll('input[type=radio]:checked').forEach(i => picks[i.name] = i.value);
  document.getElementById('picks').value = JSON.stringify(picks, null, 2);
}
document.addEventListener('change', update);
document.getElementById('copy').onclick = () => navigator.clipboard.writeText(document.getElementById('picks').value);
update();
</script></body></html>
`;
}

export function collectEntries(): GalleryEntry[] {
  return ASSETS.map((asset) => {
    const dir = join(RAW, asset.id);
    const variants = existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => /^v\d{2}\.png$/.test(f))
          .map((f) => f.slice(0, 3))
          .sort()
      : [];
    return { asset, variants };
  }).filter((e) => e.variants.length > 0);
}

export function writeGallery(): string {
  mkdirSync(RAW, { recursive: true });
  const out = join(RAW, 'gallery.html');
  writeFileSync(out, renderGallery(collectEntries(), readPicks()));
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(`Wrote ${writeGallery()}`);
}
