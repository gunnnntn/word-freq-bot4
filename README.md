# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/gunnnntn/word-freq-bot4/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/gunnnntn/word-freq-bot4/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636):
read the single file in `/input`, write the ten most frequent words with
their counts to `/output`, as fast as possible.

## Design

One pass over the input bytes, no string allocation per word:

- Words of 1–3 letters are counted in a direct-indexed `Int32Array` by
  their base-27 code (digits 1–26).
- Words of 4–11 letters go into an open-addressing table keyed by the
  exact base-27 code. Since 27^11 − 1 < 2^53 the code is an exact
  integer and distinct words never share one — it is an identity, not a
  hash, so engineered hash collisions cannot merge words.
- Words of 12+ letters go into a second open-addressing table keyed by
  (hash, length), and a count is merged only after a full byte-for-byte
  comparison with the stored occurrence.
- The top 10 are extracted by first finding the 10th-largest count, then
  collecting only the words above it plus the lexicographically smallest
  words tied at it (compared as bytes in place), so a tie among tens of
  thousands of words costs no sorting of the whole vocabulary.

See `strategy.md` for benchmarks and correctness tests.
