# Convert a three.js project (lane B)

Three conversion levels. **B0 works today**; B1/B2 are planned in `docs/PLAN_BEVY_TRANSITION.md` (W6).

## B0 — run an unmodified three.js page on weblood (available now)

Scanner + launcher (shipped):

```sh
node tools/convert/scan.mjs games/<name>            # API usage, flags, B0/B1/B2 readiness scores (--json)
node tools/convert/weblood-three.mjs games/<name>   # manifest + play-weblood-<name>.html + pair URLs (--dry-run)
```

1. Serve the repo on :8131 (`python3 -m http.server 8131`) and visit `/sw-helper.html` once (installs
   `sw-three.js`, which swaps `three` module imports for `games/three-compat/three.module.js`).
2. Put your unmodified game under `games/<name>/` (byte-for-byte, plus an `UNMODIFIED.sha256` manifest)
   or anywhere served from the repo root; create `play-weblood-<name>.html` from an existing one
   (`play-weblood-games-fps.html` redirects to the game's own `index.html`).
3. Verify: page loads, `__threeCompat.frames` advances, `errors == []`, `gaps == []`, GL error 0, and
   compare the three baseline on :8132 (`<game>/index.html`) — same camera (`__threeCompat.cam`),
   screenshot A/B, paired bench via `bench/game-frame.html?game=<name>`.
4. Known shim approximations + fixes are logged in `docs/GAME_CHALLENGE.md` and `pitfalls.md`
   (sampler-unit init, toNonIndexed, matrixWorld compose, rotation.order/quaternion, own-scale bug,
   MeshLambertMaterial -> standard, legacy distance-0 lights, spot-as-point, shadows/textures missing
   on some games).

Proven B0 fixtures: `games-fps`, `cannon-fps`, `turbo-tour`, `catapult-blade`, `sunny-meadow`
(5 games, 600+ frames 0 errors each).

## W6.2/W6.3 slice 1 — conversion report + B2 scaffold (shipped)

```sh
node tools/convert/convert.mjs <three-project-dir> --out /tmp/conv [--mode report|scaffold]
```
Writes `conversion-report.{json,md}` (per-API auto/partial/manual status + counts + manual tasks), and in scaffold
mode a valid `components.toml` (verified by `node scripts/gen_ecs.mjs --dir <out>`), `src/main.blood` with TODO
comments for manual items, and a README. Example output on games-fps: auto 61.2% of 147 API uses, 4 manual APIs.
Verify the scaffold (offline checks):
```sh
node tools/convert/verify.mjs --converted /tmp/conv [--project games/<name>]
# checks: report schema+counts, manifest present, gen_ecs --dir/--check, manual TODOs cited, B0 UNMODIFIED.sha256 (if --project)
```
This is the assistive scaffold only — full B1 JS codemod (W6.2 core) is still planned.

## B1 — ECS-native JS/TS (planned, W6.2)

`weblood scan <dir>` (static compat report + score) then `weblood convert --mode native-js <dir>`
(AST codemod: Scene→hierarchy components, Mesh/Material/Light/Camera→components, loop→systems, addons
mapped). Not shipped yet — do not assume these commands exist.

## B2 — Blood-native scaffold (planned, W6.3)

`weblood convert --mode blood <dir>`: emits `game_components.toml`, `src/*.blood` systems, prefabs,
asset manifest + a conversion report listing manual items (`file:line`, reason, effort). Honest rule:
B0 is the universal fallback; B1/B2 are assistive and partial, never claimed automatic for arbitrary
three.js code.

## Verification generated per conversion (W6.4, planned)

Original three page vs converted page: 600 frames 0 errors, screenshot SSIM >= 0.95 at frames 60/600,
paired bench R>=3 (converted not >10% slower than B0 shim run), fixed-step checksum on B2.
