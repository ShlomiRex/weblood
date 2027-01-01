#!/usr/bin/env node
// scripts/gen-llms.mjs — W7.5: build site/llms.txt (compact index <= 2 KB) and
// site/llms-full.txt (concatenated agent docs) from docs/agents/**.  Usage: node scripts/gen-llms.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const files = [
  'docs/agents/README.md', 'docs/agents/GLOSSARY.md', 'docs/agents/pitfalls.md',
  'docs/agents/write-a-game-blood.md', 'docs/agents/convert-threejs.md',
  'docs/agents/api/abi.md', 'docs/agents/api/ecs.md',
];
const abi = (read('host/web/wl.js').match(/VERSION:\s*(\d+)/) || [])[1];
const title = (p) => (read(p).match(/^# (.+)$/m) || [, p])[1];
const index = [
  '# weblood — llms.txt',
  '',
  '> weblood: zero-import Blood→wasm game kernel + JS GPU hosts. ECS (ABI ' + abi + ').',
  '> Full docs: ' + files.map((f) => 'site/' + path.basename(f)).join(', ') + ' (concatenated in site/llms-full.txt)',
  '',
  '## Docs',
  ...files.map((f) => '- [' + title(f) + '](' + f + ')'),
  '',
  '## Verify commands',
  '```sh',
  'export PATH="$HOME/.local/blood:$PATH"',
  'blood check && blood test',
  './scripts/build-kernel.sh && ./scripts/check-pins.sh',
  'node scripts/gen_ecs.mjs --check && node scripts/gen-agent-docs.mjs --check-release',
  'node tests/abi/abi-contract.mjs && node scripts/doctest.mjs --fast',
  'scripts/check-game-unmodified.sh',
  '```',
  '',
  '## Golden rules',
  '- Never edit games/**; never edit pins/goldens/tests to pass a gate.',
  '- Perf verdicts only from paired+drain protocol (R>=3, 200-frame blocks, medians).',
  '- Black frame + GL error 0 -> validateProgram: sampler unit collision (pitfalls.md #1).',
  '- New API -> regenerate ECS/agent docs (gen_ecs --check, gen-agent-docs --check-release).',
  '',
].join('\n');
const full = files.map((f) => '<!-- ' + f + ' -->\n' + read(f).trim()).join('\n\n---\n\n') + '\n';
const outs = [['site/llms.txt', index], ['site/llms-full.txt', full]];
if (CHECK) {
  let bad = 0;
  for (const [rel, text] of outs) { const f = path.join(ROOT, rel); if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== text) { console.error('gen-llms --check: STALE ' + rel); bad++; } }
  if (bad) process.exit(1);
  console.log('gen-llms --check: ok (' + outs.length + ' files)');
} else {
  for (const [rel, text] of outs) { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); console.log('gen-llms: wrote ' + rel + ' (' + text.length + ' bytes)'); }
  if (index.length > 2048) { console.error('gen-llms: llms.txt exceeds 2 KB (' + index.length + ')'); process.exit(1); }
}
