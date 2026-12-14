# Strategy — Fastest Top-10 Word Frequency Sprint in Node

## Design

Single pass over the whole input `Buffer`. Input bytes are only `a-z`
(>= 97) and whitespace space/tab/LF/CR (< 97), so the scan is two tight
loops: skip bytes < 97, then consume bytes >= 97. No per-word string is
allocated while counting.

Counting, by word length:

- **1–3 letters:** direct-indexed `Int32Array(19683)` by base-27 code
  (digits 1–26, so the code is unique per word and length is implicit).
- **4–11 letters:** open-addressing table (typed arrays, linear probing,
  occupied-slot list for extraction) keyed by the exact base-27 code.
  27^11 − 1 = 5,559,060,566,555,522 < 2^53, so the code is an exact
  integer identity — distinct words never share a code, therefore the
  engineered FNV/djb2/sdbm/Java/Murmur collisions in the hidden tests
  cannot merge words. The probe index mixes the low and high 32 bits of
  the code (`imul((code|0) ^ (code/2^32|0), 2654435761)`); using only the
  low 32 bits clustered badly on shared-prefix/suffix vocabularies
  (measured average probes 3.4–5.5 vs 1.4 for hi/lo mixing, 30k distinct
  words in a 65,536 table). Table is allocated lazily on the first
  4–11-letter word, sized by input bytes (cap 262,144), and grows by
  rehashing past 70% load, so it can never fill up.
- **12+ letters:** second open-addressing table (also lazy, growing),
  keyed by a 31-multiplier hash of the tail mixed with length and the
  first-11-letters code. A count is merged only after `Buffer.compare`
  proves the bytes identical to the stored occurrence, so hash
  collisions are handled correctly by construction. `constructor` and
  other prototype names are ordinary byte sequences here.

Extraction: pass 1 over distinct words keeps the ten largest counts to
find the 10th-place threshold; pass 2 collects words above the threshold
(at most nine) and keeps only the lexicographically smallest tied words
(at most ten) in a tiny insertion list, comparing bytes in place in the
input buffer. This avoids sorting the vocabulary and avoids
materialising/sorting a huge tie group (one hidden test ties 38,400
words). Only the final ≤10 words become strings.

Output file is written then `chmod 0644` (the `/output` directory itself
is never chmodded). `MAKEFUN_INPUT_DIR`/`MAKEFUN_OUTPUT_DIR` env vars
override `/input`/`/output` for local tests only; the grader path is the
default.

## Benchmarks (local VM, Node v24; grader is Node 22 — local numbers are
## not grader numbers, only relative variant comparisons)

In-process, warm, median of 15, synthetic datasets shaped like the
hidden tests described in RULES.txt (prose 1.68 MB/227k tokens/30k
distinct; many-distinct 0.77 MB/88k distinct; short 1.29 MB/430k tokens
of 1–3 letters; tie 0.98 MB/38.4k distinct ×3; long 3.95 MB words of
40–160 letters sharing prefixes; practice = kit p1, 1.37 MB):

Round 1 variants (ms):

| dataset | strMap | objNull | sliceMap | numMap | custom v1 | splitMap |
|---|---|---|---|---|---|---|
| prose | 86.6 | 109.1 | 63.1 | 42.7 | 33.6 | 70.7 |
| manydistinct | 51.2 | 138.4 | 39.3 | 38.6 | 20.7 | 45.1 |
| short | 92.1 | 86.8 | 41.5 | 13.4 | 19.0 | 80.3 |
| tie38k | 68.3 | 97.8 | 54.3 | 68.0 | 62.5 | 61.6 |
| long | 39.7 | 45.5 | 48.2 | 64.4 | 74.0 | 35.0 |
| practice | 75.1 | 83.2 | 43.2 | 28.6 | 24.8 | 73.9 |

Custom v1 lost on short (table allocated/scanned although all words are
≤3 letters), tie (decoding + sorting all 38.4k tied words) and long
(per-byte hash + string Map for long words). Fixes: lazy tables,
threshold extraction with in-place byte comparison of tied words,
byte-table for long words, single-comparison scan loops, code
accumulation stopped at 11 letters.

Final design, in-process warm, median of 15 (two rounds, ms):

| dataset | round 1 | round 2 |
|---|---|---|
| prose | 16.7 | 23.3 |
| manydistinct | 19.8 | 16.6 |
| short | 13.6 | 10.6 |
| tie38k | 12.0 | 12.1 |
| long | 15.8 | 16.2 |
| practice | 19.2 | 12.6 |

Cold process (`node main.ts`, includes Node start; empty `node -e ""`
median was 137 ms on this shared VM), median of 9:

| input | size | median wall |
|---|---|---|
| zipf synthetic | 2,087,168 B | 252 ms |
| zipf synthetic | 4,049,975 B | 260 ms |
| long-word synthetic | 3,950,078 B | 250 ms |
| kit practice p1 | 1,367,524 B | 248 ms |

## Correctness tests

80/80 passed against a naive split+Map+sort reference and the kit
examples (ex1, ex2, ex3, p1-practice byte-identical to reference
output). Cases: empty input; whitespace-only; single word, no trailing
newline; fewer than 10 distinct; `constructor`; tie at the 10th place;
38,400 words all tied (answer words last in byte order); prefix ordering
(`ab aba abaa abab abb abba abc abd b ba c zz`); counts 65,535 / 65,536 /
65,537 / 131,074; 3,000-letter words sharing a 2,999-letter prefix;
1,500-letter word vs itself plus one letter; CRLF / lone CR / tab runs /
leading and trailing whitespace; length 11 vs 12 boundary; 60,000
distinct medium words and 20,000 distinct long words (table growth);
60 randomised fuzz texts (word lengths 1–20, mixed separators) compared
to the naive reference; output file mode verified 0644.
