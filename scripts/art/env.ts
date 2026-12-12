import { existsSync, readFileSync } from 'node:fs';

/** Parse a minimal KEY=VALUE .env file (comments, blank lines, optional quotes). Pure. */
export function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2]!.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[m[1]!] = value;
  }
  return out;
}

/** The Gemini API key from the environment, else from .env.local. Never logged. */
export function loadApiKey(envLocalPath: string, env = process.env): string | undefined {
  if (env.GEMINI_API_KEY) return env.GEMINI_API_KEY;
  if (!existsSync(envLocalPath)) return undefined;
  return parseDotEnv(readFileSync(envLocalPath, 'utf8')).GEMINI_API_KEY || undefined;
}
