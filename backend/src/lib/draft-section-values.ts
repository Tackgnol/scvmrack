/**
 * The generation sections a character draft rolls, in flow order. Free of
 * imports and functions so `schemas/draft.ts` may depend on it (ADR 0002);
 * re-exported by `draft-seeds.ts` for existing callers.
 */

export const DRAFT_SECTIONS = [
  'name',
  'stats',
  'omens',
  'silver',
  'origin',
  'abilities',
  'gear',
  'personality',
] as const;

export type DraftSection = (typeof DRAFT_SECTIONS)[number];
export type SectionSeeds = Record<DraftSection, string>;
