# url-bitmask-double-blind

Zero-dependency ES module for packing **100 boolean checklist answers + cohort metadata into 22 URL-safe characters** (`16 bytes` with `CRC-8` corruption detection), dealing deterministic multiplayer card hands via `Mulberry32`, and computing **zero-spoiler double-blind intersections** on serverless edge runtimes.

Extracted from the production multiplayer engine powering **[PurityTestGame](https://puritytestgame.com/)**.

---

## Why This Exists

Sharing state in group-chat party games and compatibility checklists usually runs into three constraints:
1. **Chat link truncation**: Raw JSON arrays (`600+ bytes`) wrap or break inside SMS, iMessage, and Instagram DM previews. Packing at the bit level compresses 100 answers + headers + checksum into a compact **22-character Base64url token**.
2. **Unilateral privacy risk**: In two-player compatibility quizzes, if Partner A marks *"Want to Try"* on an item and Partner B marks *"Not for Me"*, Partner B should never see Partner A's unreciprocated pick. `computeDoubleBlindIntersection` discards unilateral selections before serializing response payloads.
3. **Stateless room dealing**: `seededShuffle` uses `FNV-1a` + `Mulberry32` so up to 10 mobile browsers deal the exact same card sequence from a 6-character room code without database round-trips.

---

## 16-Byte Binary Frame Layout

| Byte Offset | Bits | Field |
| :--- | :---: | :--- |
| `Byte 0` | `8` | Protocol version (`4b`) + Deck ID (`4b`) |
| `Byte 1` | `8` | Age cohort curve (`4b`) + Edition flag (`4b`) |
| `Bytes 2..14` | `104` | Up to `100` boolean answers + `4` zero pad bits |
| `Byte 15` | `8` | `CRC-8` checksum (`x^8 + x^2 + x + 1`, polynomial `0x07`) |

---

## Quick Start

```js
import {
  packBitmaskPayload,
  unpackBitmaskPayload,
  seededShuffle,
  computeDoubleBlindIntersection
} from './src/index.js';

// 1. Pack 100 boolean answers into 22 URL-safe characters
const answers = Array.from({ length: 100 }, (_, i) => i % 2 === 0);
const token = packBitmaskPayload({ version: 1, deckId: 1, cohort: 2, answers });
// -> e.g. "ARCAqqqqqqqqqqqqqqqqqg" (22 chars)

const decoded = unpackBitmaskPayload(token, 100);

// 2. Deal identical hands across devices from a room code
const hand = seededShuffle(['Card 1', 'Card 2', 'Card 3', 'Card 4'], '7K9P2M');

// 3. Zero-spoiler double-blind match (0 = pass, 1 = done, 2 = want_to_try)
const reveal = computeDoubleBlindIntersection(
  [1, 2, 2, 0], // Partner A
  [1, 2, 0, 2], // Partner B
  ['item_1', 'item_2', 'item_3', 'item_4']
);
// -> { totalCompared: 4, doneTogether: ['item_1'], mutualWishes: ['item_2'] }
// Unreciprocated wishes ('item_3' and 'item_4') remain completely hidden.
```

Run the built-in Node test suite (`Node 18+`, zero npm install needed):

```bash
node --test test/index.test.js
```

---

## Live Production Demos & Related Engineering Notes

- **Live 100-Item Checklist & 10-Seat Group Leaderboard**: [PurityTestGame.com](https://puritytestgame.com/)
- **Live 2-Player Double-Blind Intersection Engine**: [Couples Purity & Compatibility Test](https://puritytestgame.com/couples-purity-test/)
- **Age-Cohort Scoring Methodology**: [Cohort Percentile Methodology](https://puritytestgame.com/methodology/)
- **Related Articles & Reference Sheets**:
  - [How We Built a Zero-Spoiler Double-Blind Matching & Bit-Packed Party Deck in Vanilla JS (DEV Community)](https://dev.to/wanghs830/how-we-built-a-zero-spoiler-double-blind-matching-bit-packed-party-deck-in-vanilla-js-1go4)
  - [Rice Purity Score Percentiles by Age Cohort (18–19 vs. 20–22 vs. 23+): Quick Reference Sheet](https://telegra.ph/Rice-Purity-Score-Percentiles-by-Age-Cohort-18-19-vs-20-22-vs-23-Quick-Reference-12-03)

---

## License

MIT
