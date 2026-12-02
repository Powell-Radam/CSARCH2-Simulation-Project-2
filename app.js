import { cache } from './cache.js';
import { generateSequential, generateRepeated, generateRandom } from './sequences.js';

// playback variables

let currentRuns = null;
let currentStep = 0;
let playTimer = null;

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

function parseSequence() {
  const raw = document.getElementById('sequence').value.trim();

  if (!raw) {
    throw new Error('Please enter a block sequence (0–1023).');
  }

  const parts = raw.split(',');
  const values = parts.map(part => part.trim());

  if (values.some(value => value === '' || !/^\d+$/.test(value))) {
    throw new Error('Sequence must contain whole numbers separated by commas.');
  }

  const sequence = values.map(Number);

  if (sequence.some(value => value < 0 || value >= 1024)) {
    throw new Error('Every block number must be between 0 and 1023.');
  }

  return sequence;
}

// sequence generator controls

document.getElementById('generateBtn').addEventListener('click', () => {
  const length = Number(document.getElementById('sequenceLength').value);
  const error = document.getElementById('errorMsg');

  if (!Number.isInteger(length) || length < 1 || length > 200) {
    error.textContent = 'Sequence length must be a whole number from 1 to 200.';
    return;
  }

  const type = document.getElementById('sequenceGenerator').value;
  let sequence;

  if (type === 'sequential') {
    sequence = generateSequential(length);
  } else if (type === 'repeated') {
    sequence = generateRepeated(length);
  } else {
    sequence = generateRandom(length);
  }

  document.getElementById('sequence').value = sequence.join(',');
  error.textContent = '';
});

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

// step-by-step rendering

function renderStep(stepIndex) {
  if (!currentRuns) return;

  const lruEntry = currentRuns.lru.trace[stepIndex];
  const mruEntry = currentRuns.mru.trace[stepIndex];

  renderCacheState('grid-lru', lruEntry.cacheState, lruEntry.lastUsed,
    lruEntry.lineIndex, lruEntry.hit, lruEntry.evictedTag);

  renderCacheState('grid-mru', mruEntry.cacheState, mruEntry.lastUsed,
    mruEntry.lineIndex, mruEntry.hit, mruEntry.evictedTag);

  currentStep = stepIndex;

  document.getElementById('step-status').textContent =
    `Access ${stepIndex + 1} of ${currentRuns.sequence.length} — Block ${lruEntry.blockAddr}`;

  document.getElementById('prevBtn').disabled = stepIndex === 0;
  document.getElementById('nextBtn').disabled = stepIndex === currentRuns.sequence.length - 1;
  document.getElementById('playBtn').disabled = false;
  document.getElementById('playBtn').textContent = 'Play';

  document.querySelectorAll('.trace-entry').forEach((entry, index) => {
    entry.classList.toggle('current', index === stepIndex);
  });
}

function renderFinalSnapshot() {
  if (!currentRuns) return;

  const lastIndex = currentRuns.sequence.length - 1;
  const lruEntry = currentRuns.lru.trace[lastIndex];
  const mruEntry = currentRuns.mru.trace[lastIndex];

  renderCacheState('grid-lru', lruEntry.cacheState, lruEntry.lastUsed,
    lruEntry.lineIndex, lruEntry.hit, lruEntry.evictedTag);

  renderCacheState('grid-mru', mruEntry.cacheState, mruEntry.lastUsed,
    mruEntry.lineIndex, mruEntry.hit, mruEntry.evictedTag);

  document.getElementById('step-status').textContent =
    `Final snapshot — ${currentRuns.sequence.length} accesses completed`;

  document.getElementById('prevBtn').disabled = true;
  document.getElementById('nextBtn').disabled = true;
  document.getElementById('playBtn').disabled = true;
  document.getElementById('playBtn').textContent = 'Play';

  document.querySelectorAll('.trace-entry').forEach(entry => {
    entry.classList.remove('current');
  });
}

function renderTraceLog() {
  const log = document.getElementById('log');

  log.innerHTML = currentRuns.sequence.map((block, index) => {
    const lru = currentRuns.lru.trace[index];
    const mru = currentRuns.mru.trace[index];

    const lruResult = lru.hit ? 'HIT' : 'MISS';
    const mruResult = mru.hit ? 'HIT' : 'MISS';

    const lruEviction = lru.evictedTag === null ? '' : `, evicted block ${lru.evictedTag}`;
    const mruEviction = mru.evictedTag === null ? '' : `, evicted block ${mru.evictedTag}`;

    return `<div class="trace-entry" data-step="${index}">
      <strong>Step ${index + 1}:</strong> Access block ${block}<br>
      LRU: <span class="${lru.hit ? 'trace-hit' : 'trace-miss'}">${lruResult}</span>
      in cache line ${lru.lineIndex}${lruEviction}<br>
      MRU: <span class="${mru.hit ? 'trace-hit' : 'trace-miss'}">${mruResult}</span>
      in cache line ${mru.lineIndex}${mruEviction}
    </div>`;
  }).join('');
}

// playback controls

function stopPlayback() {
  if (playTimer !== null) {
    clearInterval(playTimer);
    playTimer = null;
  }

  document.getElementById('playBtn').textContent = 'Play';
}

function showCurrentView() {
  if (!currentRuns) return;

  if (document.getElementById('snapshotMode').value === 'final') {
    stopPlayback();
    renderFinalSnapshot();
  } else {
    renderStep(currentStep);
  }
}

document.getElementById('snapshotMode').addEventListener('change', () => {
  stopPlayback();
  showCurrentView();
});

document.getElementById('prevBtn').addEventListener('click', () => {
  stopPlayback();

  if (currentStep > 0) {
    renderStep(currentStep - 1);
  }
});

document.getElementById('nextBtn').addEventListener('click', () => {
  stopPlayback();

  if (currentRuns && currentStep < currentRuns.sequence.length - 1) {
    renderStep(currentStep + 1);
  }
});

document.getElementById('playBtn').addEventListener('click', () => {
  if (!currentRuns || document.getElementById('snapshotMode').value !== 'step') return;

  if (playTimer !== null) {
    stopPlayback();
    return;
  }

  if (currentStep >= currentRuns.sequence.length - 1) {
    renderStep(0);
  }

  document.getElementById('playBtn').textContent = 'Pause';

  playTimer = setInterval(() => {
    if (currentStep >= currentRuns.sequence.length - 1) {
      stopPlayback();
      return;
    }

    renderStep(currentStep + 1);
    document.getElementById('playBtn').textContent = 'Pause';
  }, 800);
});

// event handlers

document.getElementById('runBtn').addEventListener('click', () => {
  stopPlayback();

  try {
    const n = Number(document.getElementById('numBlocks').value);
    const bs = Number(document.getElementById('blockSize').value);
    const ct = Number(document.getElementById('cacheTime').value);
    const mt = Number(document.getElementById('memoryTime').value);

    if (!validateInputs(n, bs, ct, mt)) return;

    const readPolicy = document.getElementById('readPolicy').value;
    const seq = parseSequence();

    // run both policies on identical inputs

    const lruCache = new cache(n, bs, 'LRU', readPolicy, ct, mt);
    const mruCache = new cache(n, bs, 'MRU', readPolicy, ct, mt);

    const lruRun = runSequence(lruCache, seq);
    const mruRun = runSequence(mruCache, seq);

    currentRuns = {
      sequence: seq,
      lru: lruRun,
      mru: mruRun
    };

    currentStep = 0;

    // render statistics and comparison

    renderStats('stats-lru', lruRun.stats);
    renderStats('stats-mru', mruRun.stats);
    renderComparisonTable(lruRun.stats, mruRun.stats);

    // render trace log

    renderTraceLog();

    document.getElementById('prevBtn').disabled = false;
    document.getElementById('nextBtn').disabled = false;
    document.getElementById('playBtn').disabled = false;

    if (document.getElementById('snapshotMode').value === 'step') {
      renderStep(0);
    } else {
      renderFinalSnapshot();
    }

    document.getElementById('errorMsg').textContent = '';

  } catch (e) {
    document.getElementById('errorMsg').textContent = e.message;
  }
});

document.getElementById('resetBtn').addEventListener('click', () => {
  stopPlayback();

  currentRuns = null;
  currentStep = 0;

  document.getElementById('grid-lru').innerHTML = '';
  document.getElementById('grid-mru').innerHTML = '';
  document.getElementById('stats-lru').innerHTML = '';
  document.getElementById('stats-mru').innerHTML = '';

  document.getElementById('comparison-body').innerHTML =
    '<tr><td colspan="4" style="text-align:center; color:#999;">Run a simulation to see results</td></tr>';

  document.getElementById('log').textContent =
    'Run a simulation to generate the step-by-step trace.';

  document.getElementById('errorMsg').textContent = '';
  document.getElementById('step-status').textContent = 'Run a simulation to begin.';

  document.getElementById('prevBtn').disabled = true;
  document.getElementById('nextBtn').disabled = true;
  document.getElementById('playBtn').disabled = true;
  document.getElementById('playBtn').textContent = 'Play';
});