import { cache } from './cache.js';

// utilities

function isPowerOfTwo(x) {
  return x >= 1 && (x & (x - 1)) === 0;
}

function validateInputs(n, bs) {
  const err = document.getElementById('errorMsg');
  if (!isPowerOfTwo(n) || n < 4) {
    err.textContent = 'Cache blocks must be a power of 2 and at least 4.';
    return false;
  }
  if (!isPowerOfTwo(bs) || bs < 2) {
    err.textContent = 'Block size must be a power of 2 and at least 2.';
    return false;
  }
  err.textContent = '';
  return true;
}

function computeRecencyRanks(lastUsed) {
  // rank 0 = MRU (highest timestamp), highest rank = LRU (lowest timestamp)
  // empty lines (timestamp 0) get '—'
  const valid = lastUsed
    .map((u, i) => ({ u, i }))
    .filter(x => x.u > 0);
  valid.sort((a, b) => b.u - a.u);          // descending: MRU first
  const ranks = Array(lastUsed.length).fill('—');
  valid.forEach((x, rank) => { ranks[x.i] = rank; });
  return ranks;
}

// run sequence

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

// rendering functions

function renderCacheState(containerId, cacheState, lastUsed, highlightIdx = -1, hit = false, evictedTag = null) {
  const ranks = computeRecencyRanks(lastUsed);
  const container = document.getElementById(containerId);
  container.innerHTML = cacheState.map((tag, i) => {
    const valid = tag !== -1;
    let cls = 'cache-line';
    if (!valid) cls += ' invalid';
    if (i === highlightIdx) cls += hit ? ' hit' : ' miss';
    return `<div class="${cls}">
      <span>V:${valid ? 1 : 0}</span>
      <span>Tag:${valid ? tag : '—'}</span>
      <span>Rank:${valid ? ranks[i] : '—'}</span>
      <span>Used:${lastUsed[i]}</span>
      ${i === highlightIdx && evictedTag !== null ? `<span class="evicted">evicted: ${evictedTag}</span>` : ''}
    </div>`;
  }).join('');
}

function renderStats(containerId, s) {
  document.getElementById(containerId).innerHTML = `
    <div class="stat-card"><div class="value">${s.total}</div><div class="label">Total Accesses</div></div>
    <div class="stat-card"><div class="value">${s.hit}</div><div class="label">Cache Hits</div></div>
    <div class="stat-card"><div class="value">${s.miss}</div><div class="label">Cache Misses</div></div>
    <div class="stat-card"><div class="value">${(s.hitRate * 100).toFixed(1)}%</div><div class="label">Hit Rate</div></div>
    <div class="stat-card"><div class="value">${(s.missRate * 100).toFixed(1)}%</div><div class="label">Miss Rate</div></div>
    <div class="stat-card"><div class="value">${s.averageAccessTime.toFixed(2)}</div><div class="label">AMAT (cycles)</div></div>
    <div class="stat-card"><div class="value">${s.accessTime}</div><div class="label">Total Time (cycles)</div></div>
  `;
}

function renderComparisonTable(lru, mru) {
  // [metric, lruValue, mruValue, betterDirection]
  const rows = [
    ['Total Accesses',    lru.total,                    mru.total,                    'equal'],
    ['Cache Hits',        lru.hit,                      mru.hit,                      'higher'],
    ['Cache Misses',      lru.miss,                     mru.miss,                     'lower'],
    ['Hit Rate',          (lru.hitRate * 100).toFixed(1) + '%',  (mru.hitRate * 100).toFixed(1) + '%',  'higher'],
    ['Miss Rate',         (lru.missRate * 100).toFixed(1) + '%', (mru.missRate * 100).toFixed(1) + '%', 'lower'],
    ['AMAT (cycles)',     lru.averageAccessTime.toFixed(2), mru.averageAccessTime.toFixed(2), 'lower'],
    ['Total Time (cycles)', lru.accessTime,             mru.accessTime,               'lower'],
  ];

  document.getElementById('comparison-body').innerHTML = rows.map(([metric, a, b, better]) => {
    let winner = '—';
    if (better === 'equal') {
      winner = 'Tie';
    } else {
      // strip % for numeric comparison
      const numA = parseFloat(String(a).replace('%', ''));
      const numB = parseFloat(String(b).replace('%', ''));
      if (numA === numB) winner = 'Tie';
      else if (better === 'higher') winner = numA > numB ? 'LRU' : 'MRU';
      else winner = numA < numB ? 'LRU' : 'MRU';
    }
    return `<tr><td>${metric}</td><td>${a}</td><td>${b}</td><td>${winner}</td></tr>`;
  }).join('');
}

// event handlers

document.getElementById('runBtn').addEventListener('click', () => {
  const n = +document.getElementById('numBlocks').value;
  const bs = +document.getElementById('blockSize').value;
  if (!validateInputs(n, bs)) return;

  const ct = +document.getElementById('cacheTime').value;
  const mt = +document.getElementById('memoryTime').value;
  const readPolicy = document.getElementById('readPolicy').value;
  const seq = document.getElementById('sequence').value
    .split(',').map(s => +s.trim()).filter(x => !isNaN(x) && x >= 0 && x < 1024);

  if (seq.length === 0) {
    document.getElementById('errorMsg').textContent = 'Please enter a valid block sequence (0–1023).';
    return;
  }

  try {
    // run both policies on identical inputs
    const lruCache = new cache(n, bs, 'LRU', readPolicy, ct, mt);
    const mruCache = new cache(n, bs, 'MRU', readPolicy, ct, mt);
    const lruRun = runSequence(lruCache, seq);
    const mruRun = runSequence(mruCache, seq);

    const lruLast = lruRun.trace[lruRun.trace.length - 1];
    const mruLast = mruRun.trace[mruRun.trace.length - 1];

    // render LRU panel
    renderCacheState('grid-lru', lruLast.cacheState, lruLast.lastUsed,
                     lruLast.lineIndex, lruLast.hit, lruLast.evictedTag);
    renderStats('stats-lru', lruRun.stats);

    // render MRU panel
    renderCacheState('grid-mru', mruLast.cacheState, mruLast.lastUsed,
                     mruLast.lineIndex, mruLast.hit, mruLast.evictedTag);
    renderStats('stats-mru', mruRun.stats);

    // render comparison table
    renderComparisonTable(lruRun.stats, mruRun.stats);
  } catch (e) {
    document.getElementById('errorMsg').textContent = e.message;
  }
});

document.getElementById('resetBtn').addEventListener('click', () => {
  document.getElementById('grid-lru').innerHTML = '';
  document.getElementById('grid-mru').innerHTML = '';
  document.getElementById('stats-lru').innerHTML = '';
  document.getElementById('stats-mru').innerHTML = '';
  document.getElementById('comparison-body').innerHTML =
    '<tr><td colspan="4" style="text-align:center; color:#999;">Run a simulation to see results</td></tr>';
  document.getElementById('errorMsg').textContent = '';
});