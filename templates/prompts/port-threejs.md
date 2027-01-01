Port a three.js page to weblood (B0): follow docs/agents/convert-threejs.md; vendor the page unmodified with an
UNMODIFIED.sha256 manifest, add play-weblood-<name>.html, extend scripts/check-game-unmodified.sh, verify
600+ frames with __threeCompat.errors == [] and gaps == [], compare against the :8132 baseline (cam + screenshot
+ paired bench R>=3). Report approximations in docs/GAME_CHALLENGE.md.
