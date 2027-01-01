// W6.1 scan CLI tests (no browser).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const run = (dir) => JSON.parse(execFileSync(process.execPath, ['tools/convert/scan.mjs', dir, '--json'], { encoding: 'utf8' }));
const a = run('games/games-fps');
assert(a.files >= 2, 'scanned files');
assert(a.api.Scene >= 1 && a.api.Mesh >= 1, 'detects Scene/Mesh');
assert(a.api.GLTFLoader >= 1, 'detects GLTFLoader');
assert(a.api.Light >= 1, 'detects lights');
assert(a.imports.bare >= 1, 'detects bare three imports');
assert(a.scores.b0Ready === true && a.scores.b0 >= 0.99, 'games-fps is B0 ready');
assert(a.scores.b1Auto > 0.3 && a.scores.b1Auto <= 1, 'B1 auto score in range: ' + a.scores.b1Auto);
assert(Array.isArray(a.scores.notes), 'notes array');

// synthetic project: SW + CSP + raw WebGL + CDN import + ShaderMaterial
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-scan-'));
fs.writeFileSync(path.join(tmp, 'index.html'), `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'self'">
<script type="module">
import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';
import { EffectComposer, UnrealBloomPass } from 'three/addons/postprocessing/EffectComposer.js';
const r = new THREE.WebGLRenderer(); const gl = r.getContext('webgl');
const s = new THREE.Scene(); const m = new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.ShaderMaterial({}));
const c = new THREE.PerspectiveCamera(); const l = new THREE.DirectionalLight();
navigator.serviceWorker.register('./sw.js');
</script>`);
const b = run(tmp);
assert(b.flags.serviceWorker === true, 'SW flag');
assert(b.flags.csp === true, 'CSP flag');
assert(b.flags.rawWebGL === true, 'raw WebGL flag');
assert(b.imports.cdn.length >= 1, 'CDN import detected');
assert(b.imports.bare >= 1, 'bare addons import detected');
assert(b.api.ShaderMaterial >= 1 && b.api.EffectComposer >= 1, 'API usage detected');
assert(b.scores.b0 < 1, 'raw WebGL lowers B0 score');
assert(b.scores.notes.length >= 3, 'notes for SW/CSP/raw GL');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('scan.test.mjs: all assertions passed');
