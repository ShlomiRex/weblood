// bench/matrix/runner.mjs — W3.2: unified paired benchmark orchestration (schema-conformant results).
// Transport-agnostic: the caller supplies `runBlock(side, round)` that returns timing samples for one
// block (browser CDP / desktop process / synthetic test). Protocol rules enforced here:
//   * order-balanced rounds (even rounds: first side first, odd rounds: reversed)
//   * fixed block size, R >= 3, warmup frames recorded, drain result attached per block
//   * stats via stats.mjs; result object validates against bench/matrix/schema.json (shape check)
import { summarize, compare } from './stats.mjs';

export function orderForRound(sides, round) {
  const s = sides.slice();
  return (round % 2 === 0) ? s : s.reverse();
}

export async function runPaired({
  suite, scenario, sides = ['weblood', 'three'], rounds = 3, blockFrames = 200, warmupFrames = 40,
  runBlock, machine = {}, metrics = {}, notes = '', tol = 0.10, lowerIsBetter = true,
}) {
  if (rounds < 3) throw new Error('protocol requires R >= 3 rounds');
  const results = {}; const perRound = [];
  for (const s of sides) results[s] = [];
  for (let r = 0; r < rounds; r++) {
    const order = orderForRound(sides, r);
    for (const side of order) {
      const out = await runBlock(side, r, { blockFrames, warmupFrames });
      // out: { samples: number[] (ms per frame), drainMs?: number, metrics?: {}, gpuString?: string }
      if (!out || !Array.isArray(out.samples) || !out.samples.length) throw new Error(`runBlock(${side},${r}) returned no samples`);
      results[side].push({ round: r, order: order.join('>'), samples: out.samples, drainMs: out.drainMs ?? null, metrics: out.metrics || {}, gpuString: out.gpuString || machine.gpuString || 'unknown' });
    }
  }
  const doc = {
    suite, scenario, blockFrames, rounds, warmupFrames, protocol: { blockFrames, rounds, warmupFrames, drain: 'gl.finish()+1x1 readPixels per block (recorded per block)' },
    machine: { gpuString: machine.gpuString || 'unknown', host: machine.host || '', platform: machine.platform || process.platform, date: new Date().toISOString().slice(0, 10) },
    engines: {},
    notes,
  };
  const first = sides[0];
  for (const side of sides) {
    const all = [].concat(...results[side].map((x) => x.samples));
    const st = summarize(all);
    const m0 = results[side][0].metrics || {};
    doc.engines[side] = {
      stats: st, n: all.length,
      metrics: { ...metrics, ...m0 },
      blocks: results[side].map((x) => ({ round: x.round, order: x.order, n: x.samples.length, drainMs: x.drainMs, metrics: x.metrics })),
    };
  }
  if (sides.length === 2) {
    const [a, b] = sides;
    const base = results[b].flatMap((x) => x.samples), cand = results[a].flatMap((x) => x.samples);
    const cmp = compare(base, cand, { tol, lowerIsBetter });
    // convention: engines[first] is the candidate; ratio = first / other (e.g. weblood / three, or weblood / bevy)
    doc.comparison = { candidate: a, reference: b, ratio: cmp.ratio, delta: cmp.delta, tol, ok: cmp.ok, regressed: cmp.regressed, significant: cmp.mw.significant, p: cmp.mw.p, lowerIsBetter };
  }
  // shape check (schema.json required fields)
  validate(doc);
  return doc;
}

export function validate(doc) {
  const errs = [];
  for (const k of ['suite', 'scenario', 'protocol', 'machine']) if (!(k in doc)) errs.push('missing ' + k);
  if (!doc.protocol || doc.protocol.rounds < 3) errs.push('protocol.rounds < 3');
  if (!doc.engines || !Object.keys(doc.engines).length) errs.push('engines empty');
  for (const [name, e] of Object.entries(doc.engines || {})) {
    if (!e.stats || e.stats.median == null || e.stats.p95 == null || !e.n) errs.push('engine ' + name + ' stats incomplete');
  }
  if (errs.length) throw new Error('result schema violation: ' + errs.join('; '));
  return true;
}

export default { runPaired, orderForRound, validate };
