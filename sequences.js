// Three memory-access sequence generators.
// Each generator returns an array of block addresses from 0 to 1023.

function generateSequential(length) {
  return Array.from({ length }, (_, i) => i % 1024);
}

function generateRepeated(length) {
  const pattern = [0, 1, 2, 3];
  return Array.from({ length }, (_, i) => pattern[i % pattern.length]);
}

function generateRandom(length) {
  return Array.from({ length }, () => Math.floor(Math.random() * 1024));
}

export { generateSequential, generateRepeated, generateRandom };