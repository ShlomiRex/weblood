# Sunny Meadow (upstream snapshot — DO NOT EDIT)

- Repo: https://github.com/Johannett321/sunny-meadow
- Commit: f254dd2b5d47a4663cb09cf3e910bb1f760feacd
- License: MIT (see LICENSE)
- Upstream three.js dependency: `https://unpkg.com/three@0.160.0/build/three.module.js` (import map at index.html:80-82)

The game's `index.html` is byte-identical to upstream and must stay that way
(`scripts/check-game-unmodified.sh` verifies the sha256 below). Weblood runs it by
intercepting the `three` module URL at the harness level (CDP Fetch) and fulfilling it
with our three-compat shim backed by host/web/wl.js — no game source change.

```
fceb0d2b149f97eddb121dbc194d0244b7c238797c6e58f6ea8dd03ca283e569  index.html
```
