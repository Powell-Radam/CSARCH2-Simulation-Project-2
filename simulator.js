import { cache } from './cache.js';
import { generateRandom } from './sequences.js';

// Run one sequence through one cache instance.
function runSequence(cacheInstance, sequence) {
  const trace = [];

  sequence.forEach((block, i) => {
    const r = cacheInstance.accessData(block);
    trace.push({
      step: i + 1,
      blockAddr: block,
      hit: r.result === 'HIT!',
      lineIndex: r.lineIndex,
      evictedTag: r.evictedTag,
      cacheState: cacheInstance.getCacheState(),
      lastUsed: cacheInstance.getLastUsed(),
    });
  });

  return { trace, stats: cacheInstance.getStats() };
}

// Build fresh LRU and MRU caches from one config and run both on identical input.
function runSimulation(config, sequence) {
  const { numBlocks, blockSize, readPolicy, cacheTime, memoryTime } = config;

  if (!Array.isArray(sequence) || sequence.some(b => !Number.isInteger(b))) {
    throw new Error('Sequence must be an array of whole block numbers.');
  }

  const lruCache = new cache(numBlocks, blockSize, 'LRU', readPolicy, cacheTime, memoryTime);
  const mruCache = new cache(numBlocks, blockSize, 'MRU', readPolicy, cacheTime, memoryTime);

  return {
    sequence,
    lru: runSequence(lruCache, sequence),
    mru: runSequence(mruCache, sequence),
  };
}

// "Random" test case is reproducible in tests.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function range(from, to) {
  const out = [];
  if (from <= to) for (let i = from; i <= to; i++) out.push(i);
  else for (let i = from; i >= to; i--) out.push(i);
  return out;
}

// The three test cases for n cache blocks:
//   a) sequential : 0..2n-1, repeated twice
//   b) mid-repeat : 0..n-1, then 0..2n-1 twice, then the same pattern reversed
//   c) random     : 64 block accesses within 0..1023, random reusable,
function buildSpecSequences(n, seed = 1) {
  const sequential = [...range(0, 2 * n - 1), ...range(0, 2 * n - 1)];
  const midRepeat = [
    ...range(0, n - 1),
    ...range(0, 2 * n - 1), ...range(0, 2 * n - 1),
    ...range(n - 1, 0),
    ...range(2 * n - 1, 0), ...range(2 * n - 1, 0),
  ];
  const rng = mulberry32(seed);
  const random = generateRandom(64, rng);
  return { sequential, midRepeat, random };
}

// Independent fully-associative model to cross-check cache.js ('LRU' | 'MRU').
function referenceRun(n, policy, sequence) {
  const order = [];            
  const evicted = [];
  let hit = 0, miss = 0;

  for (const b of sequence) {
    const pos = order.indexOf(b);
    if (pos !== -1) {
      hit++;
      order.splice(pos, 1);
      order.push(b);
      evicted.push(null);
    } else {
      miss++;
      let ev = null;
      if (order.length === n) ev = policy === 'LRU' ? order.shift() : order.pop();
      order.push(b);
      evicted.push(ev);
    }
  }
  return { hit, miss, evicted, finalBlocks: [...order].sort((x, y) => x - y) };
}

// Returns an array of { name, pass, detail }
function runSelfTests() {
  const results = [];

  function check(name, fn) {
    try {
      const out = fn();
      if (out === true) {
        results.push({ name, pass: true, detail: '' });
      } else {
        results.push({ name, pass: false, detail: String(out) });
      }
    } catch (e) {
      results.push({ name, pass: false, detail: 'Threw: ' + e.message });
    }
  }

  const base = { numBlocks: 4, blockSize: 4, readPolicy: 'non-load-through', cacheTime: 1, memoryTime: 10 };
  const eq = (actual, expected, label) =>
    actual === expected ? true : `${label}: expected ${expected}, got ${actual}`;

  // Test case (a) sequential, n = 4: 0..7 twice
  const seqA = [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 4, 5, 6, 7];

  check('Sequential 0-7 x2, LRU: 0 hits / 16 misses', () => {
    const s = runSimulation(base, seqA).lru.stats;
    return eq(s.hit, 0, 'hits') === true ? eq(s.miss, 16, 'misses') : eq(s.hit, 0, 'hits');
  });

  check('Sequential 0-7 x2, MRU: 4 hits / 12 misses', () => {
    const s = runSimulation(base, seqA).mru.stats;
    return eq(s.hit, 4, 'hits') === true ? eq(s.miss, 12, 'misses') : eq(s.hit, 4, 'hits');
  });

  check('Sequential 0-7 x2, MRU final cache = [0,1,6,7]', () => {
    const run = runSimulation(base, seqA).mru;
    const state = run.trace[run.trace.length - 1].cacheState.join(',');
    return eq(state, '0,1,6,7', 'cache state');
  });

  // Repeated pattern fits in cache: 4 compulsory misses, rest hits for both policies
  const seqRep = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3];
  check('Repeated 0-3 x3 (fits in cache): 4 misses / 8 hits, both policies', () => {
    const run = runSimulation(base, seqRep);
    for (const p of ['lru', 'mru']) {
      const s = run[p].stats;
      if (s.miss !== 4 || s.hit !== 8) return `${p}: got ${s.hit} hits / ${s.miss} misses`;
    }
    return true;
  });

  check('Empty lines are filled before any eviction', () => {
    const run = runSimulation(base, [10, 20, 30, 40]);
    for (const p of ['lru', 'mru']) {
      if (run[p].trace.some(t => t.evictedTag !== null)) return `${p} evicted during cold fill`;
      if (run[p].trace.some(t => t.hit)) return `${p} reported a hit on cold fill`;
    }
    return true;
  });

  check('LRU evicts the least recently used block', () => {
    // fill 0,1,2,3 then touch 0 again, block 4 evicts block 1
    const run = runSimulation(base, [0, 1, 2, 3, 0, 4]).lru;
    return eq(run.trace[5].evictedTag, 1, 'evicted tag');
  });

  check('MRU evicts the most recently used block', () => {
    // fill 0,1,2,3 then touch 0 again, block 4 evicts block 0
    const run = runSimulation(base, [0, 1, 2, 3, 0, 4]).mru;
    return eq(run.trace[5].evictedTag, 0, 'evicted tag');
  });

  check('Trace length and step numbers match sequence', () => {
    const run = runSimulation(base, seqA);
    for (const p of ['lru', 'mru']) {
      if (run[p].trace.length !== seqA.length) return `${p} trace length ${run[p].trace.length}`;
      if (run[p].trace.some((t, i) => t.step !== i + 1 || t.blockAddr !== seqA[i])) {
        return `${p} step/block mismatch`;
      }
    }
    return true;
  });

  check('Trace hit/miss tallies agree with stats', () => {
    const run = runSimulation(base, seqA);
    for (const p of ['lru', 'mru']) {
      const hits = run[p].trace.filter(t => t.hit).length;
      const s = run[p].stats;
      if (hits !== s.hit || s.hit + s.miss !== s.total || s.total !== seqA.length) {
        return `${p} tally mismatch`;
      }
    }
    return true;
  });

  check('Hit rate + miss rate = 1', () => {
    const s = runSimulation(base, seqA).mru.stats;
    return Math.abs(s.hitRate + s.missRate - 1) < 1e-9 ? true : `sum = ${s.hitRate + s.missRate}`;
  });

  check('Total access time matches formula (non-load-through)', () => {
    const s = runSimulation(base, seqA).mru.stats; // 4 hits, 12 misses
    const expected = 4 * 4 * 1 + 4 * 12 * (10 + 1) + 12 * 1;
    return eq(s.accessTime, expected, 'total time');
  });

  check('Total access time matches formula (load-through)', () => {
    const cfg = { ...base, readPolicy: 'load-through' };
    const s = runSimulation(cfg, seqA).mru.stats;
    const expected = 4 * 4 * 1 + 4 * 12 * 10 + 12 * 1;
    return eq(s.accessTime, expected, 'total time');
  });

  check('Empty sequence yields zero stats without errors', () => {
    const s = runSimulation(base, []).lru.stats;
    return s.total === 0 && s.hitRate === 0 && s.missRate === 0
      ? true : 'expected all zeros';
  });

  check('Out-of-range block (1024) is rejected', () => {
    try { runSimulation(base, [1024]); } catch (e) { return true; }
    return 'no error thrown';
  });

  check('Invalid cache params are rejected (n=3, block size=3)', () => {
    for (const bad of [{ ...base, numBlocks: 3 }, { ...base, blockSize: 3 }]) {
      let threw = false;
      try { runSimulation(bad, [0]); } catch (e) { threw = true; }
      if (!threw) return 'invalid config accepted';
    }
    return true;
  });

  function matchesReference(cfg, seq, policy) {
    const run = runSimulation(cfg, seq)[policy.toLowerCase()];
    const ref = referenceRun(cfg.numBlocks, policy, seq);
    if (run.stats.hit !== ref.hit || run.stats.miss !== ref.miss) {
      return `${policy}: sim ${run.stats.hit}H/${run.stats.miss}M vs ref ${ref.hit}H/${ref.miss}M`;
    }
    for (let i = 0; i < seq.length; i++) {
      if (run.trace[i].evictedTag !== ref.evicted[i]) {
        return `${policy}: step ${i + 1} evicted ${run.trace[i].evictedTag}, reference ${ref.evicted[i]}`;
      }
    }
    const last = run.trace.length ? run.trace[run.trace.length - 1].cacheState : [];
    const finalBlocks = last.filter(t => t !== -1).sort((x, y) => x - y).join(',');
    if (finalBlocks !== ref.finalBlocks.join(',')) {
      return `${policy}: final cache ${finalBlocks} vs reference ${ref.finalBlocks.join(',')}`;
    }
    return true;
  }

  check('Spec generator (a) sequential, n=4, matches the spec example', () =>
    eq(buildSpecSequences(4).sequential.join(','), '0,1,2,3,4,5,6,7,0,1,2,3,4,5,6,7', 'sequence'));

  check('Spec generator (b) mid-repeat, n=4, matches the spec example', () => {
    const expected = '0,1,2,3,0,1,2,3,4,5,6,7,0,1,2,3,4,5,6,7,3,2,1,0,7,6,5,4,3,2,1,0,7,6,5,4,3,2,1,0';
    return eq(buildSpecSequences(4).midRepeat.join(','), expected, 'sequence');
  });

  check('Spec generator (c) random: 64 accesses within 0-1023, reproducible by seed', () => {
    const a = buildSpecSequences(4, 7).random;
    const b = buildSpecSequences(4, 7).random;
    if (a.length !== 64) return `length ${a.length}`;
    if (a.some(v => !Number.isInteger(v) || v < 0 || v > 1023)) return 'value out of range';
    return a.join(',') === b.join(',') ? true : 'same seed gave different sequences';
  });

  check('Case (b) mid-repeat n=4 (hand-verified): LRU 4 hits / 36 misses of 40', () => {
    const s = runSimulation(base, buildSpecSequences(4).midRepeat).lru.stats;
    if (s.total !== 40) return `total ${s.total}`;
    return s.hit === 4 && s.miss === 36 ? true : `got ${s.hit} hits / ${s.miss} misses`;
  });

  check('Case (b) mid-repeat n=4: MRU beats LRU on hits', () => {
    const run = runSimulation(base, buildSpecSequences(4).midRepeat);
    return run.mru.stats.hit > run.lru.stats.hit ? true
      : `MRU ${run.mru.stats.hit} hits vs LRU ${run.lru.stats.hit}`;
  });

  check('Case (a) sequential matches reference model (n = 4, 8, 16, 32; both policies)', () => {
    for (const n of [4, 8, 16, 32]) {
      const cfg = { ...base, numBlocks: n };
      const seq = buildSpecSequences(n).sequential;
      for (const p of ['LRU', 'MRU']) {
        const r = matchesReference(cfg, seq, p);
        if (r !== true) return `n=${n} ${r}`;
      }
    }
    return true;
  });

  check('Case (b) mid-repeat matches reference model (n = 4, 8, 16, 32; both policies)', () => {
    for (const n of [4, 8, 16, 32]) {
      const cfg = { ...base, numBlocks: n };
      const seq = buildSpecSequences(n).midRepeat;
      for (const p of ['LRU', 'MRU']) {
        const r = matchesReference(cfg, seq, p);
        if (r !== true) return `n=${n} ${r}`;
      }
    }
    return true;
  });

  check('Case (c) random 64 has block reuse: some hits for LRU or MRU on every seed (n=4)', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const seq = buildSpecSequences(4, seed).random;
      if (new Set(seq).size > 8) return `seed ${seed}: working set larger than 8`;
      const run = runSimulation(base, seq);
      if (run.lru.stats.hit + run.mru.stats.hit === 0) return `seed ${seed}: no hits at all`;
    }
    return true;
  });

  check('Case (c) random 64 matches reference model (30 seeds x n = 4, 8, 16, 32 x both policies)', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const seq = buildSpecSequences(4, seed).random;
      for (const n of [4, 8, 16, 32]) {
        for (const p of ['LRU', 'MRU']) {
          const r = matchesReference({ ...base, numBlocks: n }, seq, p);
          if (r !== true) return `seed=${seed} n=${n} ${r}`;
        }
      }
    }
    return true;
  });

  check('Trace integrity: accessed block sits in the reported line after every step', () => {
    const seq = buildSpecSequences(8, 3).random.concat(buildSpecSequences(8).midRepeat);
    const run = runSimulation({ ...base, numBlocks: 8 }, seq);
    for (const p of ['lru', 'mru']) {
      for (const t of run[p].trace) {
        if (t.cacheState[t.lineIndex] !== t.blockAddr) return `${p} step ${t.step}: line ${t.lineIndex} != block ${t.blockAddr}`;
      }
    }
    return true;
  });

  check('Eviction bookkeeping: only a miss on a full cache evicts, and the victim leaves', () => {
    const seq = buildSpecSequences(4, 5).random.concat(buildSpecSequences(4).midRepeat);
    const run = runSimulation(base, seq);
    for (const p of ['lru', 'mru']) {
      let prev = Array(base.numBlocks).fill(-1);
      for (const t of run[p].trace) {
        const wasFull = prev.every(v => v !== -1);
        if (t.evictedTag !== null) {
          if (t.hit) return `${p} step ${t.step}: eviction on a hit`;
          if (!wasFull) return `${p} step ${t.step}: eviction before cache was full`;
          if (!prev.includes(t.evictedTag)) return `${p} step ${t.step}: evicted block was not cached`;
          if (t.cacheState.includes(t.evictedTag) && t.evictedTag !== t.blockAddr) return `${p} step ${t.step}: victim still cached`;
        } else if (!t.hit && wasFull) {
          return `${p} step ${t.step}: miss on full cache with no eviction`;
        }
        prev = t.cacheState;
      }
    }
    return true;
  });

  check('Read policy changes time only: same hits/misses, load-through is faster', () => {
    const seq = buildSpecSequences(4).sequential;
    const nlt = runSimulation({ ...base, readPolicy: 'non-load-through' }, seq).lru.stats;
    const lt = runSimulation({ ...base, readPolicy: 'load-through' }, seq).lru.stats;
    if (nlt.hit !== lt.hit || nlt.miss !== lt.miss) return 'hit/miss counts differ between read policies';
    if (!(lt.accessTime < nlt.accessTime)) return `total time ${lt.accessTime} !< ${nlt.accessTime}`;
    return lt.averageAccessTime < nlt.averageAccessTime ? true : 'AMAT not lower for load-through';
  });

  check('Stats are well-formed on every spec case (rates in [0,1], numbers finite)', () => {
    const cases = buildSpecSequences(4);
    for (const seq of Object.values(cases)) {
      const run = runSimulation(base, seq);
      for (const p of ['lru', 'mru']) {
        const s = run[p].stats;
        for (const v of [s.hitRate, s.missRate]) if (!(v >= 0 && v <= 1)) return `${p} rate ${v}`;
        for (const v of [s.accessTime, s.averageAccessTime]) if (!Number.isFinite(v) || v < 0) return `${p} time ${v}`;
      }
    }
    return true;
  });

  check('runSimulation does not mutate the input sequence', () => {
    const seq = buildSpecSequences(4).midRepeat;
    const copy = [...seq];
    runSimulation(base, seq);
    return seq.join(',') === copy.join(',') ? true : 'input sequence was modified';
  });

  check('Trace snapshots are independent copies (not shared references)', () => {
    const run = runSimulation(base, [0, 1, 2, 3, 4]).lru;
    if (run.trace[0].cacheState === run.trace[1].cacheState) return 'cacheState arrays are shared';
    if (run.trace[0].lastUsed === run.trace[1].lastUsed) return 'lastUsed arrays are shared';
    return run.trace[0].cacheState.join(',') !== run.trace[4].cacheState.join(',') ? true : 'snapshots did not change';
  });

  check('Malformed sequences are rejected (non-array, 1.5, "a", -1)', () => {
    for (const bad of [null, 'abc', [1.5], ['a'], [-1]]) {
      let threw = false;
      try { runSimulation(base, bad); } catch (e) { threw = true; }
      if (!threw) return `accepted ${JSON.stringify(bad)}`;
    }
    return true;
  });

  return results;
}

export { runSequence, runSimulation, runSelfTests, buildSpecSequences, referenceRun };
