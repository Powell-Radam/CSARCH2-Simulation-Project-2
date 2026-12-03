// Three memory-access sequence generators.
// Each generator returns an array of block addresses from 0 to 1023.

function generateSequential(length) {
  return Array.from({ length }, (_, i) => i % 1024);
}

function generateRepeated(length) {
  const pattern = [0, 1, 2, 3];
  return Array.from({ length }, (_, i) => pattern[i % pattern.length]);
}

// Random sequence in 0..1023 sampled from `poolSize` blocks 
// for cache reuse (`rng` defaults to Math.random).
function generateRandom(length, rng = Math.random, poolSize = 8) {
  const pool = new Set();
  while (pool.size < Math.min(poolSize, 1024)) {
    pool.add(Math.floor(rng() * 1024));
  }
  const blocks = [...pool];
  return Array.from({ length }, () => blocks[Math.floor(rng() * blocks.length)]);
}

export { generateSequential, generateRepeated, generateRandom };