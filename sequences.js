// Three memory-access sequence generators based on the project spec.
function range(from, to) {
  const out = [];
  if (from <= to) for (let i = from; i <= to; i++) out.push(i);
  else for (let i = from; i >= to; i--) out.push(i);
  return out;
}

// Test Case A: 0 to 2n-1, repeated twice
function generateSequential(n) {
  return [...range(0, 2 * n - 1), ...range(0, 2 * n - 1)];
}

// Test Case B: Mid-repeat blocks
function generateRepeated(n) {
  return [
    ...range(0, n - 1),
    ...range(0, 2 * n - 1), ...range(0, 2 * n - 1),
    ...range(n - 1, 0),
    ...range(2 * n - 1, 0), ...range(2 * n - 1, 0),
  ];
}

// Test Case C: 64 random blocks (0-1023)
function generateRandom(length = 64) {
  return Array.from({ length }, () => Math.floor(Math.random() * 1024));
}

export { generateSequential, generateRepeated, generateRandom };