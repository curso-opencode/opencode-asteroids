# AGENTS.md

Single-file Asteroids clone on HTML5 Canvas. No build system, no dependencies, no tests.

## Run / verify
- Open `index.html` in a browser, or `npx serve .` then visit http://localhost:3000.
- There is no automated test, lint, typecheck, or build step. Do not invent `npm`/`pytest` commands — none exist. Verification is manual: play the game and check visuals/behavior.

## Architecture
- All game logic lives in `game.js` (one file). `index.html` only hosts the `<canvas>` and loads `game.js` via a `<script>` tag.
- Entry point: `initGame()` then `requestAnimationFrame(loop)` at the bottom of `game.js`. Each frame runs `update(dt)` → `draw()`.
- Entities are plain classes: `Ship`, `Asteroid`, `Bullet`, `Particle`. Game state is module-level globals (`ship`, `bullets`, `asteroids`, `particles`, `score`, `lives`, `level`, `state`).
- World is toroidal via `wrap(v, max)`. Canvas size is hardcoded as `W=800`/`H=600` in `game.js` and must match the `<canvas width/height>` in `index.html` — change both together.

## Conventions
- Identifiers in English; comments in Spanish, only when they add value. Code should be self-documenting; avoid superfluous comments.
- Prefer simplicity, small functions, DRY. No "magic" — clarity over cryptic expressions.

## Docs vs code
- `README.md` mentions power-ups and a special "estrella fugaz" asteroid type, but these are **not** implemented in `game.js`. Trust the code; the README overstates current features.
