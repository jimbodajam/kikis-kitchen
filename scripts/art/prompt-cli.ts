import { promptCommand } from './manual';
import { CHARACTER_REFS, STYLE_REFS } from './paths';

try {
  console.log(
    promptCommand(process.argv.slice(2), { styleRefs: STYLE_REFS, characterRefs: CHARACTER_REFS }),
  );
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  console.error(
    'Usage: npm run art:prompt -- <ids...> | --group <g> | --all [--bg green|magenta|white]',
  );
  process.exitCode = 1;
}
