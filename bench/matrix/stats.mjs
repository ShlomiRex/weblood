// bench/matrix/stats.mjs — shared statistics for every benchmark suite (W3.1).
// Protocol helpers: median / p95 / trimmed mean, Mann-Whitney U noise flag and a
// regression verdict against stored baselines. No dependencies.
export function sorted(a) { return Float64Array.from(a).sort(); }
export function median(a) { const s = sorted(a); if (!s.length) return null; const m = s.length >> 1; return s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2; }
export function percentile(a, p) { const s = sorted(a); if (!s.length) return null; const i = Math.min(s.length - 1, Math.floor(p * s.length)); return s[i]; }
export function p95(a) { return percentile(a, 0.95); }
export function mean(a) { if (!a.length) return null; let t = 0; for (const v of a) t += v; return t / a.length; }
export function stdev(a) { const m = mean(a); if (m === null || a.length < 2) return 0; let t = 0; for (const v of a) t += (v - m) * (v - m); return Math.sqrt(t / (a.length - 1)); }
export function trimmedMean(a, frac = 0.1) {
  const s = Array.from(sorted(a)); if (!s.length) return null;
  const k = Math.floor(s.length * frac);
  const t = s.slice(k, s.length - k);
  return mean(t.length ? t : s);
}
export function ratio(a, b) { return (a != null && b) ? a / b : null; }

// Rank-based Mann-Whitney U two-sided asymptotic test (normal approximation, tie-corrected).
export function mannWhitney(a, b) {
  const n1 = a.length, n2 = b.length;
  if (!n1 || !n2) return { u: null, z: null, p: 1, significant: false };
  const all = a.map((v) => ({ v, g: 0 })).concat(b.map((v) => ({ v, g: 1 }))).sort((x, y) => x.v - y.v);
  const N = n1 + n2; const ranks = new Float64Array(N); const tieCounts = [];
  for (let i = 0; i < N;) {
    let j = i; while (j + 1 < N && all[j + 1].v === all[i].v) j++;
    const r = (i + j + 2) / 2; // average rank (1-based)
    for (let k = i; k <= j; k++) ranks[k] = r;
    if (j > i) tieCounts.push(j - i + 1);
    i = j + 1;
  }
  let R1 = 0; for (let i = 0; i < N; i++) if (all[i].g === 0) R1 += ranks[i];
  const U1 = R1 - n1 * (n1 + 1) / 2;
  const U = Math.min(U1, n1 * n2 - U1);
  const mu = n1 * n2 / 2;
  let tieSum = 0; for (const t of tieCounts) tieSum += t * t * t - t;
  const sigma = Math.sqrt(n1 * n2 / 12 * ((N + 1) - tieSum / (N * (N - 1))));
  const z = sigma > 0 ? (U1 - mu) / sigma : 0;
  // two-sided p from the normal approximation via erfc
  const p = Math.min(1, erfc(Math.abs(z) / Math.SQRT2));
  return { u: U, z, p, significant: p < 0.05 };
}
function erfc(x) {
  // Abramowitz & Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return x >= 0 ? y : 2 - y;
}

export function summarize(samples) {
  const a = Array.from(samples || []);
  return { n: a.length, median: median(a), p95: p95(a), mean: mean(a), trimmedMean: trimmedMean(a), stdev: stdev(a), min: a.length ? Math.min(...a) : null, max: a.length ? Math.max(...a) : null };
}

// Comparison of candidate vs baseline: regression when the median is >tol worse AND the shift is
// statistically distinguishable (Mann-Whitney p<0.05) OR the median regressed > 2*tol.
export function compare(baselineSamples, candidateSamples, { tol = 0.10, lowerIsBetter = true } = {}) {
  const base = summarize(baselineSamples), cand = summarize(candidateSamples);
  if (base.median == null || cand.median == null) return { ok: false, reason: 'empty samples', base, cand };
  const r = cand.median / base.median;
  const delta = lowerIsBetter ? r - 1 : 1 - r;
  const mw = mannWhitney(baselineSamples, candidateSamples);
  const regressed = delta > tol && (mw.significant || delta > 2 * tol);
  return { ok: !regressed, regressed, ratio: r, delta, tol, mw, base, cand };
}

export function verdictFromBlocks(blocks, { tol = 0.10, lowerIsBetter = true } = {}) {
  // blocks: array of per-block arrays (e.g. 200-frame timing samples) — flatten for stats.
  const flat = [].concat(...blocks);
  return summarize(flat);
}

export default { median, p95, percentile, mean, stdev, trimmedMean, ratio, mannWhitney, summarize, compare, verdictFromBlocks, sorted };
