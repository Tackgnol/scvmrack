/**
 * The class enums as literal tuples, free of imports so JSON schemas can read them without
 * pulling the Prisma client into the schema layer. `repositories/prisma-enum-parity.ts` holds
 * these to the database's own enums at compile time, so a schema change cannot drift past them.
 */

export const CLASS_SOURCES = ['main_book', 'zine', 'the_rack', 'user'] as const;
export const CLASS_STATUSES = ['draft', 'active', 'archived'] as const;
export const CLASS_VISIBILITIES = ['private', 'public'] as const;
export const GETTING_BETTER_RULES = ['book', 'book_plus_ability', 'specialist'] as const;

export type ClassSource = (typeof CLASS_SOURCES)[number];
export type ClassStatus = (typeof CLASS_STATUSES)[number];
export type ClassVisibility = (typeof CLASS_VISIBILITIES)[number];
export type GettingBetterRule = (typeof GETTING_BETTER_RULES)[number];
