# Kiki's Kitchen

Cozy Diner Dash-style restaurant game (an original game in that genre: no Diner Dash names, characters or art), built as a gift. All code is written by Claude. The plan is in `docs/MVP_PLAN.md`.

## Stack

Phaser 4 + TypeScript (strict) + Vite, Vitest, ESLint and Prettier. Node 26.

## Commands

- `npm run check`: lint, unit tests and build. Must pass before every commit.
- `npm run dev`: dev server on port 5173 (strict). In a parallel session, use `npx vite --port <other>` instead.
- `npx prettier --write .`: format.

## Architecture rules

- `src/sim/` is pure TypeScript game logic. **No Phaser, no DOM** (ESLint enforces the Phaser part). Other layers import only from `src/sim/index.ts`.
- The sim mutates `GameState` in place. `tick(state, dt)` and `applyCommand(state, cmd)` return `GameEvent[]`. All randomness goes through `state.rng` (seeded), so a run is fully reproducible.
- The view (`src/view/`) only reads state and consumes events. It never changes state directly. Input (`src/input/`) turns pointer events into `Command`s.
- Every gameplay tunable lives in `src/data/balance.ts`, and the room geometry in `src/data/layout.ts` (logical 1280x720).
- Keep touch in mind: hit targets of at least 48px, no hover-only interactions, no right-click.

## Conventions

- Prefix unused parameters with `_`.
- Commit messages end with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
