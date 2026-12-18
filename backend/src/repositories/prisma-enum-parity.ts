import type {
  ClassStatus,
  ClassVisibility,
  GettingBetterRule,
  ModerationReportReason,
  ModerationReportStatus,
} from '@prisma/client';
import { CLASS_STATUSES, CLASS_VISIBILITIES, GETTING_BETTER_RULES } from '../lib/class-enum-values.js';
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

export type ClassStatusParity = Assert<SameMembers<typeof CLASS_STATUSES, ClassStatus>>;
export type ClassVisibilityParity = Assert<SameMembers<typeof CLASS_VISIBILITIES, ClassVisibility>>;
export type GettingBetterRuleParity = Assert<SameMembers<typeof GETTING_BETTER_RULES, GettingBetterRule>>;
export type ModerationReportReasonParity = Assert<
  SameMembers<typeof MODERATION_REPORT_REASONS, ModerationReportReason>
>;
export type ModerationReportStatusParity = Assert<
  SameMembers<typeof MODERATION_REPORT_STATUSES, ModerationReportStatus>
>;
