import { randomBytes } from 'node:crypto';
import { DRAFT_SECTIONS, type SectionSeeds } from '../lib/draft-section-values.js';

/**
 * Where a new draft's entropy comes from. Kept out of the seed model so that model stays a pure
 * function of (class choice, seeds): everything below `lib/draft-seeds.ts` is reproducible from
 * the seeds it is handed, and only this module decides what a fresh one is.
 */

/** A fresh 32-byte seed as 64 lowercase hex characters, matching `SEED_PATTERN`. */
export function randomSeed(): string {
  return randomBytes(32).toString('hex');
}

/** One fresh seed per generation section. */
export function randomSectionSeeds(): SectionSeeds {
  return Object.fromEntries(DRAFT_SECTIONS.map((section) => [section, randomSeed()])) as SectionSeeds;
}
