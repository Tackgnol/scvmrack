import assert from 'node:assert/strict';
import { test } from 'node:test';

import { randomSectionSeeds, randomSeed } from '../../src/adapters/seed-source.js';
import { DRAFT_SECTIONS } from '../../src/lib/draft-section-values.js';
import { SEED_PATTERN } from '../../src/lib/draft-seeds.js';

test('randomSeed produces 64-char lowercase hex and differs between calls', () => {
  const a = randomSeed();
  const b = randomSeed();
  assert.match(a, SEED_PATTERN);
  assert.match(b, SEED_PATTERN);
  assert.notEqual(a, b);
});

test('randomSectionSeeds covers every section with valid seeds', () => {
  const seeds = randomSectionSeeds();
  assert.deepEqual(Object.keys(seeds).sort(), [...DRAFT_SECTIONS].sort());
  for (const section of DRAFT_SECTIONS) {
    assert.match(seeds[section], SEED_PATTERN);
  }
});
