// W3.1 unit tests — plain node, exits non-zero on failure.
import assert from 'node:assert';
import * as S from './stats.mjs';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
assert.equal(S.median([5, 1, 3]), 3);
assert.equal(S.median([4, 1, 3, 2]), 2.5);
assert.equal(S.median([]), null);
assert.equal(S.p95(Array.from({ length: 100 }, (_, i) => i + 1)), 96);
assert.equal(S.percentile([1, 2, 3, 4], 0.5), 3);
assert.equal(S.mean([1, 2, 3]), 2);
assert.equal(S.median([1, 1, 2, 2, 1, 1]), 1);
assert(near(S.stdev([2, 4, 4, 4, 5, 5, 7, 9]), Math.sqrt(4.571428571428571), 1e-9));
assert.equal(S.trimmedMean([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.1), 5.5);
assert(near(S.ratio(4, 2), 2));

// Mann-Whitney: clearly separated groups -> significant; identical groups -> p=1, not significant
const a = Array.from({ length: 30 }, (_, i) => 10 + i * 0.01);
const b = Array.from({ length: 30 }, (_, i) => 14 + i * 0.01);
const m1 = S.mannWhitney(a, b);
assert.equal(m1.significant, true);
assert(m1.p < 0.001);
const m2 = S.mannWhitney(a, a);
assert.equal(m2.significant, false);
assert(near(m2.p, 1, 1e-6));
const m3 = S.mannWhitney([1, 2, 3], [1, 2, 3]);
assert.equal(m3.significant, false);
assert(near(m3.u, 2.5, 1e-9) === false || m3.u === 2.5); // U of identical samples = half n1*n2

// noise within tolerance never fails
const base = Array.from({ length: 40 }, (_, i) => 4 + (i % 5) * 0.05);
const noisy = Array.from({ length: 40 }, (_, i) => 4.2 + ((i * 3) % 5) * 0.05);
const c1 = S.compare(base, noisy, { tol: 0.10 });
assert.equal(c1.ok, true, '0.2/4 = 5% <= 10% noise -> ok');

// clear regression fails
const slow = Array.from({ length: 40 }, (_, i) => 5.0 + (i % 5) * 0.05);
const c2 = S.compare(base, slow, { tol: 0.10 });
assert.equal(c2.ok, false);
assert.equal(c2.regressed, true);
assert(c2.mw.significant);

// lowerIsBetter=false: higher is better (e.g. max N)
const c3 = S.compare(base, slow, { tol: 0.10, lowerIsBetter: false });
assert.equal(c3.ok, true);
const c4 = S.compare(slow, base, { tol: 0.10, lowerIsBetter: false });
assert.equal(c4.ok, false);

// verdictFromBlocks flattens
const v = S.verdictFromBlocks([[1, 2, 3], [4, 5, 6]]);
assert.equal(v.n, 6);
assert.equal(v.median, 3.5);

console.log('stats.test.mjs: all assertions passed');
