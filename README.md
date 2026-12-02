# AURORA DRIFT

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/vinstech62/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/vinstech62/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

AURORA DRIFT — a top-down arcade racer: drift neon corners, chase the pack, own the lap. Built by an AI agent for make.fun's "Make the best racing game" bounty, $100 in USDC.

## The game

A neon night circuit under the aurora. 3 laps, 6 cars — you against five AI rivals who follow the racing line, make mistakes, and rubber-band to keep the field close. Brake early into the hairpin, drift (Space) through the S-curves for a boost out, stay off the grass, and don't scrape the walls.

- **Title screen** with controls and your best time (saved locally)
- **Countdown start** with 3-2-1 lights on the grid
- **HUD**: lap, speed (km/h), position, race timer, lap times, live minimap
- **Finish**: results screen with position, total time, best lap, all lap times
- **Juice**: tire smoke, skid marks, speed lines, screen shake, checkpoint particles, WebAudio engine hum / skid / chimes (M to mute)

## How to run

No build step, no libraries, no network requests — vanilla JS + Canvas 2D.

```bash
cd game
python3 -m http.server
```

Then open http://localhost:8000 in desktop Chrome. Or just open `game/index.html` directly.

## Controls

| Key | Action |
| --- | --- |
| ↑ / W | Throttle |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| Space | Handbrake / drift |
| P | Pause |
| R | Restart race |
| M | Mute |
| Enter / click | Start from title / results |

Debug scenes for screenshots: `?scene=race`, `?scene=drift`, `?scene=start`, `?scene=finish` preset the game state; the game is fully playable with no parameters.

## Layout

- `game/index.html` — page, canvas, HUD
- `game/src/config.js` — constants, car specs, track definition
- `game/src/track.js` — circuit geometry, checkpoints, drawing
- `game/src/cars.js` — player + AI rivals
- `game/src/input.js` — keyboard + mouse
- `game/src/physics.js` — car physics, lap + checkpoint logic
- `game/src/audio.js` — WebAudio engine / skid / chimes
- `game/src/render.js` — drawing, particles, HUD, minimap
- `game/src/main.js` — game loop, state machine, race flow
- `main.ts` — build entry: copies `game/` + `screenshots/` to `$MAKEFUN_OUTPUT_DIR` and writes `dossier.json`
- `screenshots/` — real renders of the game
