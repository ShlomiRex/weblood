# Catapult & Blade (upstream snapshot — DO NOT EDIT)
- Repo: https://github.com/marceld23/Catapult-Blade
- Commit: 5afdbf4a53fef35a0b20b2a70ba463c2f0ddfdee
- License: MIT (see LICENSE)
- three.js: vendored at src/vendor/three.module.js (r160/170), re-exported by src/three.js
- verify: (cd games/catapult-blade && shasum -a 256 -c UNMODIFIED.sha256)
We run it unmodified; sw-three.js intercepts the same-origin vendored three.module.js URL and serves
games/three-compat/three.module.js (weblood-backed THREE shim).
