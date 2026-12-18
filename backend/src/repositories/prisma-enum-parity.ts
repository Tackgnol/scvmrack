import type {
  Prisma,
  Class,
  ClassSource,
  ClassStatus,
  ClassVisibility,
  GettingBetterRule,
  ModerationReportReason,
  ModerationReportStatus,
} from '@prisma/client';
import {
  CLASS_SOURCES,
  CLASS_STATUSES,
  CLASS_VISIBILITIES,
  GETTING_BETTER_RULES,
} from '../lib/class-enum-values.js';
import { availableWhere, usableByWhere, type ClassVersionRef } from '../lib/class-model.js';
import { MODERATION_REPORT_REASONS, MODERATION_REPORT_STATUSES } from '../lib/moderation-enum-values.js';

/**
 * Holds the domain's enum tuples to the database's own enums, at the layer that owns Prisma.
 * The tuples live in import-free modules so JSON schemas can read them; this file is the only
 * place that compares them with the generated client, which keeps the API from drifting from
 * the schema without putting the client behind the schema layer.
 *
 * A `Type '"…"' does not satisfy the constraint 'true'` error here means a Prisma enum gained
 * or lost a value: add or remove it in the matching `*-enum-values.ts` tuple.
 */

/** `false` unless the tuple names exactly the enum's members, with nothing extra and nothing missing. */
type SameMembers<Tuple extends readonly string[], Enum extends string> = [Tuple[number]] extends [Enum]
  ? [Enum] extends [Tuple[number]]
    ? true
    : false
  : false;

type Assert<T extends true> = T;

export type ClassSourceParity = Assert<SameMembers<typeof CLASS_SOURCES, ClassSource>>;
export type ClassStatusParity = Assert<SameMembers<typeof CLASS_STATUSES, ClassStatus>>;
export type ClassVisibilityParity = Assert<SameMembers<typeof CLASS_VISIBILITIES, ClassVisibility>>;
export type GettingBetterRuleParity = Assert<SameMembers<typeof GETTING_BETTER_RULES, GettingBetterRule>>;
export type ModerationReportReasonParity = Assert<
  SameMembers<typeof MODERATION_REPORT_REASONS, ModerationReportReason>
>;
export type ModerationReportStatusParity = Assert<
  SameMembers<typeof MODERATION_REPORT_STATUSES, ModerationReportStatus>
>;

/**
 * The class filters stay in `lib/class-model.ts` beside the predicates they must agree with
 * (`availableWhere` with `isAvailable`, `usableByWhere` with `mayUse`), so the pair cannot be
 * changed in isolation. This is where they are proved to still be valid Prisma queries.
 */
type ValidClassFilter<T extends Prisma.ClassWhereInput> = T;

export type AvailableWhereIsAQuery = ValidClassFilter<typeof availableWhere>;
export type UsableByWhereIsAQuery = ValidClassFilter<ReturnType<typeof usableByWhere>>;

/**
 * The domain names the eight columns its permission rules read (`lib/class-model.ts`) without
 * importing the client. This proves that list still matches the row: a renamed column fails on
 * `keyof`, a retyped one fails the mutual check.
 */
type SameShape<Domain, Row> = [Domain] extends [Row] ? ([Row] extends [Domain] ? true : false) : false;

export type ClassVersionRefParity = Assert<SameShape<ClassVersionRef, Pick<Class, keyof ClassVersionRef>>>;
