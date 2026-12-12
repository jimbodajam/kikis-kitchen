import { writeGallery } from './gallery';
import { importImages } from './manual';
import { RAW } from './paths';

const [assetId, ...files] = process.argv.slice(2);
importImages(assetId ?? '', files, RAW)
  .then((created) => {
    writeGallery();
    console.log(`Imported ${created.join(', ')} for ${assetId}. Review: art/raw/gallery.html`);
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    console.error('Usage: npm run art:import -- <asset-id> "<image file>" [more files...]');
    process.exitCode = 1;
  });
