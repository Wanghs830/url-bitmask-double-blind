/**
 * url-bitmask-double-blind
 * Zero-dependency binary state codec (100 booleans + metadata -> 22 Base64url chars),
 * CRC-8 checksum, seeded Mulberry32 PRNG, and zero-spoiler double-blind intersection.
 */

const B64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * Deterministic 32-bit FNV-1a string hash for room/deck seeds.
 * @param {string} seedStr
 * @returns {number} Unsigned 32-bit integer
 */
export function hashSeedString(seedStr) {
  let h = 2166136261;
  const str = String(seedStr ?? '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Seeded Mulberry32 PRNG returning uniform floats in [0, 1).
 * @param {number} seedInt
 * @returns {() => number}
 */
export function mulberry32(seedInt) {
  let a = seedInt >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic Fisher-Yates shuffle using a string or integer seed.
 * @template T
 * @param {readonly T[]} items
 * @param {string | number} seed
 * @returns {T[]}
 */
export function seededShuffle(items, seed) {
  const arr = Array.from(items);
  const rng = mulberry32(typeof seed === 'number' ? seed : hashSeedString(seed));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * CRC-8 checksum (polynomial 0x07: x^8 + x^2 + x + 1).
 * Catches truncated or mutated chat/SMS URL tokens.
 * @param {Uint8Array} bytes
 * @param {number} [length=bytes.length]
 * @returns {number}
 */
export function crc8(bytes, length = bytes.length) {
  let crc = 0x00;
  for (let i = 0; i < length; i++) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x80) ? (((crc << 1) ^ 0x07) & 0xff) : ((crc << 1) & 0xff);
    }
  }
  return crc;
}

export function toBase64Url(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64URL_ALPHABET[(triple >> 18) & 0x3f];
    out += B64URL_ALPHABET[(triple >> 12) & 0x3f];
    if (i + 1 < bytes.length) out += B64URL_ALPHABET[(triple >> 6) & 0x3f];
    if (i + 2 < bytes.length) out += B64URL_ALPHABET[triple & 0x3f];
  }
  return out;
}

export function fromBase64Url(token) {
  const clean = String(token ?? '').trim();
  const vals = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = B64URL_ALPHABET.indexOf(clean[i]);
    if (idx === -1) throw new Error(`Invalid Base64url character at index ${i}`);
    vals.push(idx);
  }
  const byteLen = Math.floor((vals.length * 6) / 8);
  const out = new Uint8Array(byteLen);
  let bitBuf = 0;
  let bitCount = 0;
  let pos = 0;
  for (const v of vals) {
    bitBuf = (bitBuf << 6) | v;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      out[pos++] = (bitBuf >> bitCount) & 0xff;
    }
  }
  return out;
}

/**
 * Packs up to 100 boolean flags + 4 header nibbles into a 16-byte (22-char Base64url) token
 * protected by a trailing CRC-8 byte.
 *
 * @param {{
 *   version?: number,
 *   deckId?: number,
 *   cohort?: number,
 *   edition?: number,
 *   answers: boolean[]
 * }} payload
 * @returns {string} 22-character URL-safe token
 */
export function packBitmaskPayload({
  version = 1,
  deckId = 1,
  cohort = 0,
  edition = 0,
  answers = []
}) {
  if (!Array.isArray(answers) || answers.length > 100) {
    throw new RangeError('answers must be an array of at most 100 booleans');
  }
  const buf = new Uint8Array(16);
  buf[0] = ((version & 0x0f) << 4) | (deckId & 0x0f);
  buf[1] = ((cohort & 0x0f) << 4) | (edition & 0x0f);

  for (let i = 0; i < answers.length; i++) {
    if (answers[i]) {
      const byteIndex = 2 + (i >> 3);
      const bitOffset = 7 - (i & 7);
      buf[byteIndex] |= (1 << bitOffset);
    }
  }
  buf[15] = crc8(buf, 15);
  return toBase64Url(buf);
}

/**
 * Unpacks and validates a 22-character Base64url bitmask token.
 * Throws if length or CRC-8 checksum fails.
 *
 * @param {string} token
 * @param {number} [questionCount=100]
 */
export function unpackBitmaskPayload(token, questionCount = 100) {
  const buf = fromBase64Url(token);
  if (buf.length !== 16) {
    throw new Error(`Expected 16-byte payload, got ${buf.length} bytes`);
  }
  const expectedCrc = crc8(buf, 15);
  if (buf[15] !== expectedCrc) {
    throw new Error('CRC-8 integrity check failed (corrupted or truncated token)');
  }
  const version = (buf[0] >> 4) & 0x0f;
  const deckId = buf[0] & 0x0f;
  const cohort = (buf[1] >> 4) & 0x0f;
  const edition = buf[1] & 0x0f;
  const answers = new Array(questionCount);
  for (let i = 0; i < questionCount; i++) {
    const byteIndex = 2 + (i >> 3);
    const bitOffset = 7 - (i & 7);
    answers[i] = Boolean((buf[byteIndex] >> bitOffset) & 1);
  }
  return { version, deckId, cohort, edition, answers };
}

/**
 * Zero-spoiler double-blind intersection for two-player compatibility checklists.
 * Choice states: 0 = pass / not_for_me, 1 = done_together, 2 = want_to_try.
 * Unreciprocated `2`s (one-sided wishes) are discarded so neither participant faces unilateral exposure.
 *
 * @param {readonly number[]} hostChoices
 * @param {readonly number[]} partnerChoices
 * @param {readonly (string | number)[]} itemIds
 */
export function computeDoubleBlindIntersection(hostChoices, partnerChoices, itemIds) {
  const doneTogether = [];
  const mutualWishes = [];
  const len = Math.min(hostChoices.length, partnerChoices.length, itemIds.length);

  for (let i = 0; i < len; i++) {
    const a = hostChoices[i];
    const b = partnerChoices[i];
    if (a === 1 && b === 1) {
      doneTogether.push(itemIds[i]);
    } else if ((a === 2 && b === 2) || (a === 2 && b === 1) || (a === 1 && b === 2)) {
      mutualWishes.push(itemIds[i]);
    }
  }
  return {
    totalCompared: len,
    doneTogether,
    mutualWishes
  };
}
