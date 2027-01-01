Write a weblood game from scratch: read docs/agents/README.md and write-a-game-blood.md; declare components,
a query and systems in kernel/ecs/components.toml; regenerate with node scripts/gen_ecs.mjs; add a demo page
under examples/<id>/ following examples/28-ecs-world; verify with blood test, node tests/abi/abi-contract.mjs,
node scripts/doctest.mjs --fast and a browser probe (window.__demo: frames > 600, err == null).
