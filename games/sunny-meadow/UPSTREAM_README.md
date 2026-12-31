# ✨ Sunny Meadow

A tiny open-world 3D collect-a-thon that lives in **one HTML file**. No build step, no
bundler, no package manager, no server required — open the file and you are playing.

Roll around a pastel meadow of low-poly hills, bounce off mushrooms, double-jump between
floating islands, and hunt down all 51 crystals as fast as you can.

![Sunny Meadow gameplay](docs/screenshots/gameplay.png)

## Play it

**Double-click `index.html`.** That's the whole install.

Verified in Chrome. Browsers differ in how much they allow on `file://` URLs, so if yours
refuses to run the page, serve the folder instead — one command, no dependencies:

```bash
python3 -m http.server 8000    # then open http://localhost:8000
```

The game pulls [three.js](https://threejs.org) from a CDN, so it needs an internet
connection to load (your browser caches it after the first time). See
[Running fully offline](#running-fully-offline) if you'd rather vendor it.

To put it on the web, point GitHub Pages at this repo — there is nothing to build, so the
repository root is already a working site.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| `Space` | Jump — press again in mid-air to **double-jump** |
| `Shift` | Dash (walk 8 u/s → dash 14 u/s) |
| Mouse | Look around (click the canvas to capture the cursor) |
| Scroll wheel | Zoom the camera between 3 and 14 units |
| `Esc` | Release the cursor |

Land on a **mushroom cap** or run over a **jump pad** for a launch that beats any jump —
that's how you reach the floating islands.

## What's in the world

|  |  |
| --- | --- |
| ![Double jump](docs/screenshots/double-jump.png) | **Double jump.** A second press in mid-air fires a particle burst and a rising chime. Every landing kicks up sparks. |
| ![Launched high above the meadow](docs/screenshots/launch.png) | **Bouncy mushrooms and jump pads.** Land on a cap and it squashes, glows and flings you far above the treetops — with a jump still in hand for the way down. |
| ![Floating islands](docs/screenshots/floating-islands.png) | **Six floating islands** drift and bob overhead, each with a tree and a crystal waiting on top. |
| ![The lake](docs/screenshots/lake.png) | **A lake** ringed by hovering crystals, with a rainbow trail chasing you across the water. |

<p align="center">
  <img src="docs/screenshots/title.png" alt="Sunny Meadow title screen" width="640">
</p>

Also scattered around: 110 trees in five colours, up to 60 mushrooms and 240 flowers (the
scatter loops skip anything that would land in the lake), 50 rocks, 18 drifting clouds,
14 camera-facing butterflies, 220 ambient sparkles, and 8 jump pads. Collecting all
51 crystals ends the run and shows your time.

## How it works

Everything is in [`index.html`](index.html) — about 1,170 lines of vanilla ES modules with
three.js as the single dependency. The file reads top to bottom in the order the game
builds itself:

| Section | Lines | What happens |
| --- | --- | --- |
| `Audio` | 87–255 | Every sound is synthesised at runtime with the Web Audio API — no audio files. A triangle-wave lead plus a filtered sawtooth bass loop a C-major melody; jumps, bounces, collects and footsteps are one-shot oscillators and noise buffers. |
| Scene, sky, lights | 258–324 | A back-side sphere with a custom three-stop gradient shader for the sky, a shadow-casting sun, a hemisphere light for bounce, and a pink fill light. |
| Terrain | 326–366 | `noise2()` sums four sine/cosine waves into a height field, baked into a 200×200-segment plane. Vertex colours blend green → lime → pink with altitude; `flatShading` gives the faceted look. |
| Lake | 367–376 | A translucent, slightly emissive circle at `y = -1.6`. |
| Prop factories | 380–558 | `makeTree`, `makeMushroom`, `makeFlower`, `makeRock`, `makeFloatingIsland`, `makeCrystal`, `makeJumpPad`, `makeCloud` — each builds a `THREE.Group` from primitives and picks colours from a palette. |
| World scatter | 560–684 | A seeded LCG (`RNG`, seed `1234567`) places every prop, so **the world is identical on every load**. Scatter loops skip the lake area. |
| Player | 686–735 | A sphere body with eyes, cheeks, a hat, and a blob shadow that scales with altitude. |
| Particles | 737–828 | `ParticleBurst` for collect/jump/land bursts, an ambient sparkle field, and a 60-point ring-buffer rainbow trail. |
| Controls & physics | 829–878 | Pointer-lock mouse look, yaw/pitch camera, gravity of 28 u/s², a two-jump budget (one off the ground, one in the air), dash. |
| Main loop | 920–1166 | Input → velocity → gravity → terrain snap, then mushroom and jump-pad collisions, crystal pickup, camera follow, and all the ambient animation. |

A few things worth knowing if you're reading the code:

- **There is no physics engine and no collision mesh.** The ground check is a single
  `heightAt(x, z)` call — the same noise function the mesh was built from — so the player
  is always snapped to the analytic terrain, not to triangles.
- **The world is deterministic.** Props use the seeded `RNG`; only particles and
  butterflies use `Math.random()`, so layout never changes between runs.
- **Nothing is persisted.** No cookies, no `localStorage`, no network calls beyond the
  three.js import. Refresh and you start over.

## Tweaking it

Fun one-line changes, all in `index.html`:

| Line | Constant | Try |
| --- | --- | --- |
| 335 | `TERRAIN_SIZE = 320` | A bigger or smaller meadow (bounds follow automatically). |
| 862 | `GRAVITY = 28` | Drop to `12` for a moon-jump feel. |
| 947 | `speed = dashing ? 14 : 8` | Faster dashing. |
| 866 | `vel.y = 12` | Jump height. |
| 859 | `jumpsLeft = 2` | Triple jump — set to `3`. |
| 659 | `i < 40` | Number of ground crystals (the HUD total updates itself). |
| 383 | `let s = 1234567` | A brand-new world layout from the same code. |

## Running fully offline

The import map at the top of the `<script>` block points `three` at a CDN. To vendor it:

```bash
curl -o three.module.js https://unpkg.com/three@0.160.0/build/three.module.js
```

Then change the import map to point at the local copy:

```html
<script type="importmap">
{ "imports": { "three": "./three.module.js" } }
</script>
```

Note that a relative import like this needs the local-server command above — browsers
won't load a sibling module file over `file://`.

## Project layout

```
index.html                     the entire game
docs/screenshots/              images used by this README
docs/capture-screenshots.js    script that regenerates those screenshots
CONTRIBUTING.md                how to run, change and submit
LICENSE                        MIT
```

## Browser support

Needs WebGL, ES modules and import maps — every current browser has them. Tested in
Chrome. Mouse look uses the Pointer Lock API, so this is a desktop game: there are no
touch controls yet, which is [a good first contribution](CONTRIBUTING.md).

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). The bar is
low and the codebase is one file, so it's an easy project to hack on.

## License

[MIT](LICENSE) © Johan Svartdal. three.js is © the three.js authors, also MIT.
