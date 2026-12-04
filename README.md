# CSARCH2 Simulation Project 2 — Machine 6: Fully Associative Cache (LRU vs. MRU)

Web-based cache memory simulator for **Machine 6**, comparing **Fully Associative (FA) + LRU** and **Fully Associative (FA) + MRU** side by side on the same memory access sequence.

#### Hosted Link: https://powell-radam.github.io/CSARCH2-Simulation-Project-2/
#### Video Link:

## 1. Running Locally

The application uses native JavaScript ES modules, so it must be served over HTTP (opening `index.html` directly via `file://` will not load the modules):

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## 2. System Specifications & Parameters

| Parameter | Specification |
|---|---|
| Machine configuration | **Machine 6:** Fully Associative (FA) + LRU vs. Fully Associative (FA) + MRU |
| Mapping | Fully associative (any main memory block may be placed in any cache line) |
| Replacement policies | LRU (Least Recently Used) and MRU (Most Recently Used), executed side by side |
| Block size (`B`) | Parameterized; power of 2; minimum 2 words, no strict maximum (16+ words recommended; UI default: 4) |
| Number of cache blocks (`n`) | Parameterized; power of 2; minimum 4 blocks, no strict maximum (16+ blocks recommended; UI default: 4) |
| Main memory size | Fixed at 1024 blocks (valid block indices `0`–`1023`) |
| Read policy | Parameterized: **Non-load-through** or **Load-through** |
| Cache access time (`tc`) | Parameterized in cycles (UI default: `1` cycle) |
| Memory access time (`tm`) | Parameterized in cycles per word (UI default: `10` cycles) |
| Cache line state | Valid bit (`V`: `0`/`1`), Tag (block address; `-1` / `—` when empty), Recency Rank (`0` = MRU), logical timestamp (`Used`), and eviction indicator |

**Input validation:** `n` must be a power of 2 and at least `4`; `B` must be a power of 2 and at least `2`; the access sequence must be non-empty and contain only whole numbers from `0` to `1023`.

### System Outputs
- **Visual cache-state snapshot** rendered side by side for LRU and MRU, highlighting the accessed line (hit/miss) and any evicted block.
- **Display mode toggle:** switch between **Final Snapshot** and **Step-by-step** animated trace (`Previous`, `Next`, `Play` / `Pause` at 800 ms per step).
- **Text trace log:** full per-access log showing block address, hit/miss status, target cache line, and evicted block (always generated regardless of display mode).
- **Statistical outputs (all 7 required metrics):**
  1. Total memory access count
  2. Cache hit count
  3. Cache miss count
  4. Cache hit rate
  5. Cache miss rate
  6. Average Memory Access Time (AMAT)
  7. Total memory access time
- **Side-by-side comparison table** summarizing all 7 metrics and highlighting the better-performing policy per metric.

## 3. Replacement Behavior

- The cache starts completely empty (all lines invalid, `tag = -1`, `lastUsed = 0`).
- On a miss while empty lines exist, the incoming block is placed in the lowest-indexed empty line (no eviction).
- On a miss when the cache is full:
  - **LRU** evicts the line with the smallest `lastUsed` timestamp.
  - **MRU** evicts the line with the largest `lastUsed` timestamp.
- A logical clock increments by 1 on every access and is written to the accessed line's `lastUsed` field, so every occupied line has a unique timestamp.
- The simulation models a read-only workload (no write-back/write-through traffic).

## 4. Timing Assumptions & Formulas

Let `B` = block size (words), `tc` = cache access time (cycles), `tm` = main memory access time per word (cycles), `h` = cache hits, and `m` = cache misses.

- **Non-load-through:** On a miss, the cache is checked (`tc`), the entire `B`-word block is transferred from main memory into the cache (`B · tm`), and the data is then read from the cache.
- **Load-through:** On a miss, the cache is checked (`tc`) and the requested data is passed to the CPU as the block loads from main memory, avoiding the extra cache read latency.

As implemented in [`cache.js`](cache.js):

```text
Average Memory Access Time (AMAT, per reference):
  Non-load-through:  AMAT = hitRate · tc + missRate · (tc + B · tm + tc)
  Load-through:      AMAT = hitRate · tc + missRate · (tc + B · tm)

Total Memory Access Time (whole-block, B words per access):
  Non-load-through:  Total = (h · B · tc) + (m · (tc + B · (tm + tc)))
  Load-through:      Total = (h · B · tc) + (m · (tc + B · tm))
```

Note that `AMAT` models a single-word reference (`tc` on hit, `+1 · tc` extra penalty per miss under non-load-through), whereas `Total Memory Access Time` accounts for reading all `B` words of each accessed block (`B · tc` on hit, `+B · tc` extra penalty per miss under non-load-through).

## 5. Test Cases

With `n` = number of cache blocks (implemented in [`sequences.js`](sequences.js)):

| Test Case | Pattern | Example (`n = 4`) |
|---|---|---|
| **A. Sequential** | `0` to `2n - 1`, repeated twice (`4n` accesses) | `0,1,2,3,4,5,6,7, 0,1,2,3,4,5,6,7` |
| **B. Mid-repeat** _("Repeated Blocks" in UI)_ | `0` to `n - 1`, then `0` to `2n - 1` twice; then reversed (`n - 1` to `0`, then `2n - 1` to `0` twice) (`10n` accesses) | `0,1,2,3, 0..7, 0..7, 3,2,1,0, 7..0, 7..0` |
| **C. Random** | 64 random block indices in `0`–`1023` | 64 random values in `[0, 1023]` |

## 6. Test Case Analysis (LRU vs. MRU)

### Simulation Setup
Following the specification's recommendation (`16+` cache blocks and `16+` words per block):
- **Cache blocks (`n`):** `16`
- **Block size (`B`):** `16` words
- **Main memory:** `1024` blocks
- **Timing:** `tc = 1` cycle, `tm = 10` cycles/word

<details>
<summary>64-block Case C sequence used in the table and screenshots below</summary>

```text
838,155,839,725,147,334,417,643,276,632,558,317,266,214,362,1006,49,132,787,264,84,899,525,959,285,163,728,759,302,604,333,827,770,722,444,473,1003,728,213,348,144,84,276,91,115,403,845,3,234,91,1019,203,155,450,678,994,476,990,486,445,809,70,931,498
```

</details>

### Results Summary

| Case | Read Policy | Replacement | Total Accesses | Hits | Misses | Hit Rate | Miss Rate | AMAT (cycles) | Total Time (cycles) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| A. Sequential | Non-load-through | LRU | 64 | 0 | 64 | 0.0% | 100.0% | 162.00 | 11,328 |
| A. Sequential | Non-load-through | MRU | 64 | 16 | 48 | 25.0% | 75.0% | 121.75 | 8,752 |
| A. Sequential | Load-through | LRU | 64 | 0 | 64 | 0.0% | 100.0% | 161.00 | 10,304 |
| A. Sequential | Load-through | MRU | 64 | 16 | 48 | 25.0% | 75.0% | 121.00 | 7,984 |
| B. Mid-repeat | Non-load-through | LRU | 160 | 16 | 144 | 10.0% | 90.0% | 145.90 | 25,744 |
| B. Mid-repeat | Non-load-through | MRU | 160 | 77 | 83 | 48.1% | 51.9% | 84.52 | 15,923 |
| B. Mid-repeat | Load-through | LRU | 160 | 16 | 144 | 10.0% | 90.0% | 145.00 | 23,440 |
| B. Mid-repeat | Load-through | MRU | 160 | 77 | 83 | 48.1% | 51.9% | 84.00 | 14,595 |
| C. Random | Non-load-through | LRU | 64 | 2 | 62 | 3.1% | 96.9% | 156.97 | 11,006 |
| C. Random | Non-load-through | MRU | 64 | 2 | 62 | 3.1% | 96.9% | 156.97 | 11,006 |
| C. Random | Load-through | LRU | 64 | 2 | 62 | 3.1% | 96.9% | 156.00 | 10,014 |
| C. Random | Load-through | MRU | 64 | 2 | 62 | 3.1% | 96.9% | 156.00 | 10,014 |

### Case A — Sequential Sequence
- **Behavior:** The workload scans `2n = 32` blocks twice on a cache that holds only `n = 16` blocks.
- **LRU (0 hits, 0.0%):** Classic cyclic thrashing. After blocks `0`–`15` fill the cache, accessing `16`–`31` evicts `0`–`15` in order. When the second pass returns to `0`, it has already been evicted, so every single access misses.
- **MRU (16 hits, 25.0%):** Once blocks `0`–`15` fill the cache, accessing `16`–`31` repeatedly evicts only the single most recently used slot (leaving `{0..14, 31}` resident at the end of pass 1). On pass 2, blocks `0`–`14` all hit (15 hits), `15`–`30` churn a single slot without touching `31`, and block `31` hits at step 64 (16th hit).
- **Winner:** **MRU**, reducing AMAT by **24.8%** (`162.00 → 121.75` non-LT; `161.00 → 121.00` LT).

### Case B — Mid-repeat Blocks
- **Behavior:** Starts with `0`–`15`, sweeps `0`–`31` twice, then reverses (`15`–`0`, followed by `31`–`0` twice) for 160 total accesses.
- **LRU (16 hits, 10.0%):** Scores all 16 of its hits immediately on steps 17–32 (the direct repeat of `0`–`15`). Once `16`–`31` streams in, every `2n`-block pass evicts the exact blocks needed next, producing **0 hits across the remaining 128 accesses** — including all three reversed passes.
- **MRU (77 hits, 48.1%):** Matches LRU's 16 initial hits, then preserves older blocks (`0`–`14` / `0`–`13`) across the larger sweeps instead of flushing them. Because those older blocks remain resident, MRU continues to score hits on both the second forward sweep and all three reversed sweeps.
- **Winner:** **MRU**, achieving nearly 5× as many hits and lowering AMAT by **42.1%** (`145.90 → 84.52` non-LT; `145.00 → 84.00` LT).

### Case C — Random Sequence
- **Behavior:** 64 uniformly random block indices drawn from a 1024-block main memory.
- **LRU vs. MRU:** Because the address space (`1024`) is much larger than both the cache (`16`) and the sequence length (`64`), almost every access is a compulsory miss to a never-before-seen block. In this run, both policies record **2 hits / 62 misses (`3.1%` hit rate)** — on completely different blocks: **LRU** hits on the two short-distance repeats (step 38: block `728`, step 50: block `91`), whereas **MRU** hits on two early blocks pinned since the initial fill (step 43: block `276`, step 53: block `155`). Because uniform random accesses have no systematic locality, whichever repeats happen to occur are purely by chance.
- **Winner:** **Tie** (no consistent advantage for either replacement policy under uniform random access).

### Non-load-through vs. Load-through
Across all three test cases and both replacement policies, **Load-through** consistently outperforms **Non-load-through** without changing hit/miss counts:
- In **AMAT**, load-through reduces the miss penalty by `1 · tc` (`1` cycle), lowering AMAT by `missRate · tc` (e.g., `1.00` cycle for Case A LRU at 100% miss rate: `161.00` vs. `162.00`; `0.75` cycles for Case A MRU at 75% miss rate: `121.00` vs. `121.75`).
- In **Total Memory Access Time**, load-through saves `B · tc` (`16` cycles) per miss (e.g., Case A LRU: `10,304` vs. `11,328` cycles, a difference of `64 × 16 = 1,024` cycles).
- The performance gap grows linearly with the number of misses, so policies with higher miss counts (like LRU in Cases A and B) see the largest absolute cycle savings from load-through.

### Overall Conclusion
- **MRU outperforms LRU** on sequential and looping workloads whose working set exceeds cache capacity (`2n > n`, Cases A and B), because LRU suffers from cyclic thrashing while MRU retains a stable subset of older blocks.
- **LRU and MRU perform identically** on uniform random workloads (Case C), where misses are dominated by compulsory misses rather than replacement decisions.
- In general, **LRU** is advantageous when workloads exhibit strong temporal locality within a working set that fits inside the cache (`≤ n` blocks), whereas **MRU** excels when scanning loops larger than the cache.

## 7. Screenshots

All 14 verification screenshots are stored in [`/Screenshots`](Screenshots/):

| # | Category | Description | Screenshot |
|---|---|---|---|
| 01 | Normal (Case A) | Sequential, Non-load-through (`n = 16, B = 16`) | [01_caseA_sequential_non-lt.png](Screenshots/01_caseA_sequential_non-lt.png) |
| 02 | Normal (Case A) | Sequential, Load-through (`n = 16, B = 16`) | [02_caseA_sequential_lt.png](Screenshots/02_caseA_sequential_lt.png) |
| 03 | Normal (Case B) | Mid-repeat, Non-load-through (`n = 16, B = 16`) | [03_caseB_midrepeat_non-lt.png](Screenshots/03_caseB_midrepeat_non-lt.png) |
| 04 | Normal (Case B) | Mid-repeat, Load-through (`n = 16, B = 16`) | [04_caseB_midrepeat_lt.png](Screenshots/04_caseB_midrepeat_lt.png) |
| 05 | Normal (Case C) | Random (64 accesses), Non-load-through (`n = 16, B = 16`) | [05_caseC_random_non-lt.png](Screenshots/05_caseC_random_non-lt.png) |
| 06 | Normal (Case C) | Random (64 accesses), Load-through (`n = 16, B = 16`) | [06_caseC_random_lt.png](Screenshots/06_caseC_random_lt.png) |
| 07 | Display Mode | Step-by-step animated trace mid-run (Step 17 of 64: LRU evicts `0`, MRU evicts `15`) | [07_step_by_step_midrun.png](Screenshots/07_step_by_step_midrun.png) |
| 08 | Different Inputs | Minimum valid parameters (`n = 4, B = 2`), Sequential | [08_params_minimum_n4_b2.png](Screenshots/08_params_minimum_n4_b2.png) |
| 09 | Different Inputs | Larger & custom parameters (`n = 32, B = 32, tc = 2, tm = 20`), Sequential | [09_params_custom_n32_b32.png](Screenshots/09_params_custom_n32_b32.png) |
| 10 | Special Case | Repeated single block / high hit rate (`0,0,0,0,0,0,0,0`, 87.5% hits) | [10_edge_all_hits.png](Screenshots/10_edge_all_hits.png) |
| 11 | Special Case | Single memory access (`0`, 1 miss) | [11_edge_single_access.png](Screenshots/11_edge_single_access.png) |
| 12 | Edge Case (Validation) | Non-power-of-2 cache blocks (`n = 6`) error handling | [12_edge_invalid_power_of_2.png](Screenshots/12_edge_invalid_power_of_2.png) |
| 13 | Edge Case (Validation) | Out-of-range block address (`1024`) error handling | [13_edge_out_of_range_address.png](Screenshots/13_edge_out_of_range_address.png) |
| 14 | Edge Case (Validation) | Empty block sequence error handling | [14_edge_empty_sequence.png](Screenshots/14_edge_empty_sequence.png) |

## 8. Repository Structure

```text
index.html     Web UI layout and configuration controls
styles.css     Layout, grid, comparison table, and trace log styling
app.js         UI controller, input validation, simulation runner, step playback, trace log
cache.js       Fully associative cache engine (LRU/MRU, read policies, stats, timing)
sequences.js   Spec-compliant sequence generators (Sequential, Mid-repeat, Random)
README.md      System specifications, timing formulas, and 3-case analysis
Screenshots/   Test case and edge case screenshots
```
