import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ASSETS } from './manifest';
import { PICKS } from './paths';

/** assetId -> chosen variant name, e.g. { "table-2": "v03" }. */
export type Picks = Record<string, string>;

/** Validate a picks object. Pure: returns a list of problems (empty = fine). */
export function validatePicks(picks: unknown, knownIds = ASSETS.map((a) => a.id)): string[] {
  if (typeof picks !== 'object' || picks === null || Array.isArray(picks)) {
    return ['picks.json must be an object like { "table-2": "v01" }'];
  }
  const problems: string[] = [];
  for (const [id, variant] of Object.entries(picks)) {
    if (!knownIds.includes(id)) problems.push(`unknown asset id "${id}"`);
    if (typeof variant !== 'string' || !/^v\d{2}$/.test(variant)) {
      problems.push(`"${id}": variant must look like "v01", got ${JSON.stringify(variant)}`);
    }
  }
  return problems;
}

export function readPicks(path = PICKS): Picks {
  if (!existsSync(path)) return {};
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  const problems = validatePicks(parsed);
  if (problems.length) throw new Error(`Bad ${path}:\n  ${problems.join('\n  ')}`);
  return parsed as Picks;
}

export function writePicks(picks: Picks, path = PICKS): void {
  const sorted = Object.fromEntries(Object.entries(picks).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(path, JSON.stringify(sorted, null, 2) + '\n');
}
