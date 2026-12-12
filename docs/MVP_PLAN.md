# Kiki's Kitchen: Tracer-Bullet MVP Plan

## Goal

The thinnest version of the game that works from start to finish: one playable shift of a cozy Diner Dash-style restaurant game in the browser, using greybox art. It should answer one question: **is running the floor fun?** Every system the full game needs (sim, input, render, scoring, tests, deploy) exists here in its simplest form, so later work extends what's already here instead of rewriting it.

## In scope

- One room: a door with a waiting line, **4 tables** (two 2-seat, two 4-seat), a **kitchen counter**, and a **dish tub**.
- One server character that **walks to wherever you click** and works through a **queue of actions**.
- **2 customer types**: _Regular_ (average patience) and _Hurried_ (less patience, bigger tips).
- One **3-minute shift** with a tips goal, then an **end-of-shift summary** with a Play again button.
- Simple game feel: patience hearts, a floating "+$" on tips, a chain-bonus popup, and an order bubble over each table.
- Logical resolution 1280×720, scaled to fit the window. Hit targets of at least 48px so touch works later.

## Out of scope (later)

AI art and audio, multiple levels or days, upgrades, story, saving, drag-to-seat, seat-color matching, a phone-specific layout, menus and settings.

## The core loop

```
Party arrives at door ─► [click party, click table] Seat
   └─ Reading menu (timer) ─► Ready to order ─► [click table] Take order
   └─ [click counter] Drop order ─► Kitchen cooks (timer) ─► Food ready
   └─ [click counter] Pick up ─► [click table] Serve ─► Eating (timer)
   └─ Ready to pay ─► [click table] Collect tips ─► Party leaves, table dirty
   └─ [click table] Clear ─► [click dish tub] Drop dishes ─► Table free
```

- **Patience:** each party has 5 hearts. They drain while the party waits on _you_ (in line, ready to order, waiting for food, ready to pay) and refill a little when you serve them. At 0 hearts the party leaves without tipping. Cozy rule: walkouts lose money but never fail the shift.
- **Tips** = base × hearts left × type multiplier.
- **Chain bonus:** doing the same kind of action several times in a row (serve, serve, serve) gives an increasing bonus. This rewards planning.
- **Server hands:** the server can carry 2 things at once (plates or dish stacks).

## Architecture

The rule that matters most: **the game simulation is plain TypeScript with no Phaser imports.** Phaser only draws the sim and turns clicks into commands.

```
src/
  sim/                 # Pure TS, deterministic, fully unit-tested
    types.ts           # Party, Table, Server, Station, Command, GameState
    state.ts           # createInitialState(config, seed)
    tick.ts            # tick(state, dtMs): timers, patience, movement, spawning
    commands.ts        # applyCommand(state, cmd): validates and queues actions
    actionQueue.ts     # server's queue: walk to target, then perform the action
    scoring.ts         # tips, chain bonus
    rng.ts             # seeded RNG (mulberry32)
    events.ts          # emitted events (TipEarned, PartyLeft...) for view effects
  data/
    balance.ts         # all tunables: patience rates, cook times, spawn curve, tips
    layout.ts          # room positions for tables, counter, door, tub, walk nodes
  input/
    InputMapper.ts     # pointer and touch hit-test → Command. Keyboard can be added later.
  view/
    scenes/Boot.ts, Shift.ts, Summary.ts
    sprites/           # greybox renderers: one per entity type
    fx.ts              # floating text, tweens, hearts
  main.ts              # Phaser game config, Scale.FIT
tests/
  sim/*.test.ts        # Vitest
  e2e/smoke.spec.ts    # Playwright
```

- **Fixed timestep:** the sim ticks every 50ms. The view tweens between snapshots so movement looks smooth.
- **Sim → view communication:** the view reads `GameState` every frame and consumes `events` for one-off effects. The view never changes the state directly.
- **Commands** are intents such as `{ type: 'interact', target: 'table:2' }` and `{ type: 'seat', party, table }`. The sim decides what "interact" means from the table's state. This makes input swappable (mouse now, touch and keyboard later).
- **Movement:** straight-line walking between layout nodes at a fixed speed. A small waypoint graph keeps the server in the aisles. No A* until a layout needs it.
- **Debug hook:** in dev builds, `window.__kiki` exposes state, `setSeed`, `timeScale` and `issueCommand`, so Playwright and I can drive and inspect the game.

## Tooling

- Vite + TypeScript (strict) + Phaser 4, using npm.
- Vitest for the sim, Playwright for one smoke test (load, play a scripted order, screenshot).
- ESLint + Prettier.
- `git init`. Deploy to GitHub Pages via Actions at the last milestone so your wife can play from a link.

## Milestones

| #   | Milestone                | Done when                                                                                                                                                           |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0  | **Scaffold**             | `npm run dev` shows a Phaser canvas. Lint, test and build all pass. Git repo exists.                                                                                |
| M1  | **Sim core**             | The party state machine, action queue, patience, tips and chains are unit-tested. A scripted, seeded full shift runs headless and finishes with the expected score. |
| M2  | **Greybox view + input** | The room is drawn as shapes. Clicking queues actions, which show as numbered markers. The server walks and acts, and tables show their state.                       |
| M3  | **Shift loop + juice**   | 3-minute timer, tips goal, summary screen, Play again. Hearts, floating tips and chain popups work. A balance pass is done.                                         |
| M4  | **Playtest build**       | Deployed to a URL, and the Playwright smoke test passes. **Your wife plays it**, and we write down what's fun and what isn't.                                       |

M4 is where we decide what comes next: art pipeline, more levels, personal touches.

## Acceptance check for the MVP

- One shift can be played start to finish with the mouse alone, with no console errors.
- The game can't get stuck: every party eventually leaves (served or walked out), and every table eventually becomes free.
- The same seed and the same command script always give the same score (tested).
- Changing a number in `balance.ts` changes the feel with no code changes.

## Questions to answer during the M4 playtest

- Is 3 minutes the right length? Too frantic or too sleepy?
- Click-to-seat or drag-to-seat?
- Does the chain bonus feel rewarding, or is it invisible?
- What would make her smile? This feeds the personalization list (her favorite foods, regular customers, in-jokes, who Kiki is).
