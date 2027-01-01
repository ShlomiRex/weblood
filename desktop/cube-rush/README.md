# Cube Rush — desktop app (macOS)

`CubeRush.app` is a tiny native macOS shell (Swift + WKWebView) that starts a local static server for
this repo and shows the weblood ECS game `examples/game-cube-rush/` in a real app window. The game logic
and rendering are the same weblood ECS game as on the web (kernel wasm + host `wl.js`).

- Build: `./scripts/build-game-desktop.sh` → `dist/desktop/CubeRush.app`
- Play: `open dist/desktop/CubeRush.app` (or double-click it)
- Smoke test: `dist/desktop/CubeRush.app/Contents/MacOS/CubeRush --smoke` (loads the game, prints
  `SMOKE_DEMO` / `SMOKE_HUD`, exits 0)
- Controls: WASD / arrows move, collect green gems, avoid red cubes, 3 lives, 60 s, R restarts.

Verified: `--smoke` printed `frames 232, err null, state play, entities 6, records 6, calls 3`,
HUD `CUBE RUSH score 0 time 56.1s lives ♥♥`.
