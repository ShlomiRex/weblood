// W3.2 runner + W3.5 report tests (synthetic blocks — no browser).
import assert from 'node:assert';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { runPaired, orderForRound, validate } from './runner.mjs';

assert.deepEqual(orderForRound(['weblood', 'three'], 0), ['weblood', 'three']);
assert.deepEqual(orderForRound(['weblood', 'three'], 1), ['three', 'weblood']);
assert.deepEqual(orderForRound(['weblood', 'three'], 2), ['weblood', 'three']);

const calls = [];
const doc = await runPaired({
  suite: 'B6', scenario: 'synthetic_iter', sides: ['weblood', 'three'], rounds: 3, blockFrames: 20, warmupFrames: 4,
  machine: { gpuString: 'TEST GPU', host: 'node', platform: 'test' },
  runBlock: async (side, round, opts) => {
    calls.push(side + ':' + round);
    const base = side === 'weblood' ? 1.0 : 2.0;
    const samples = Array.from({ length: opts.blockFrames }, (_, i) => base + (i % 4) * 0.01);
    return { samples, drainMs: 0.3, metrics: { calls: side === 'weblood' ? 2 : 6, tris: 1000 }, gpuString: 'TEST GPU' };
  },
});
// order-balanced sequence
assert.deepEqual(calls, ['weblood:0', 'three:0', 'three:1', 'weblood:1', 'weblood:2', 'three:2']);
assert.equal(doc.engines.weblood.n, 60);
assert.equal(doc.engines.three.n, 60);
assert.equal(doc.protocol.rounds, 3);
assert.equal(validate(doc), true);
// candidate (first side = weblood) is faster than reference three -> ratio ~0.5, not a regression
assert(doc.comparison.ratio > 0.45 && doc.comparison.ratio < 0.55, 'ratio ~0.5, got ' + doc.comparison.ratio);
assert.equal(doc.comparison.ok, true);
assert.equal(doc.engines.weblood.metrics.calls, 2);
// R < 3 rejected
await assert.rejects(runPaired({ suite: 'B6', scenario: 'x', rounds: 2, runBlock: async () => ({ samples: [1] }) }), /R >= 3/);
// empty samples rejected
await assert.rejects(runPaired({ suite: 'B6', scenario: 'x', runBlock: async () => ({ samples: [] }) }), /no samples/);

// report CLI on a temp result file
const tmp = '/tmp/matrix-test-' + process.pid + '.json';
fs.writeFileSync(tmp, JSON.stringify(doc));
const out = execFileSync(process.execPath, ['bench/matrix/report.mjs', tmp], { encoding: 'utf8' });
assert(out.includes('synthetic_iter'), 'report table printed');
assert(out.includes('wrote bench/results/summary.json'));
const sum = JSON.parse(fs.readFileSync('bench/results/summary.json', 'utf8'));
assert(sum.rows.some((r) => r.scenario === 'synthetic_iter' && r.engine === 'weblood'));
fs.rmSync(tmp, { force: true });
console.log('runner.test.mjs: all assertions passed');
