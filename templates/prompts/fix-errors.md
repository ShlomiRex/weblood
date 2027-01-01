Fix weblood errors: reproduce in a browser probe (window.__demo or __threeCompat), check __threeCompat.errors,
gaps and gl.getError()==0; consult docs/agents/pitfalls.md; prefer root-cause fixes; never edit pins/goldens/tests
to pass a gate; commit with the fix and gate results.
