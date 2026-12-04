import test from 'node:test';
import assert from 'node:assert/strict';
import {
  packBitmaskPayload,
  unpackBitmaskPayload,
  seededShuffle,
  computeDoubleBlindIntersection
} from '../src/index.js';

test('packs 100 booleans + headers into 22 Base64url chars and unpacks losslessly', () => {
  const answers = Array.from({ length: 100 }, (_, i) => i % 3 === 0 || i === 99);
  const token = packBitmaskPayload({ version: 2, deckId: 5, cohort: 3, edition: 1, answers });
  assert.equal(token.length, 22);

  const decoded = unpackBitmaskPayload(token, 100);
  assert.equal(decoded.version, 2);
  assert.equal(decoded.deckId, 5);
  assert.equal(decoded.cohort, 3);
  assert.equal(decoded.edition, 1);
  assert.deepEqual(decoded.answers, answers);
});

test('rejects corrupted or truncated tokens via CRC-8', () => {
  const answers = Array.from({ length: 100 }, (_, i) => i < 42);
  const token = packBitmaskPayload({ answers });
  const mutated = token.slice(0, 10) + (token[10] === 'A' ? 'B' : 'A') + token.slice(11);
  assert.throws(() => unpackBitmaskPayload(mutated), /CRC-8/);
});

test('seededShuffle produces identical card deals across clients for the same room code', () => {
  const deck = Array.from({ length: 50 }, (_, i) => `Q${i + 1}`);
  assert.deepEqual(seededShuffle(deck, 'ROOM-7K9P'), seededShuffle(deck, 'ROOM-7K9P'));
  assert.notDeepEqual(seededShuffle(deck, 'ROOM-7K9P'), seededShuffle(deck, 'ROOM-2X4M'));
});

test('computeDoubleBlindIntersection reveals mutual picks while hiding one-sided wishes', () => {
  const ids = ['q1', 'q2', 'q3', 'q4'];
  const partnerA = [1, 2, 2, 0]; // q2 mutual wish, q3 unilateral wish by A
  const partnerB = [1, 2, 0, 2]; // q4 unilateral wish by B
  const res = computeDoubleBlindIntersection(partnerA, partnerB, ids);
  assert.deepEqual(res.doneTogether, ['q1']);
  assert.deepEqual(res.mutualWishes, ['q2']);
});
