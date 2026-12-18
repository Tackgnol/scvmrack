/**
 * The moderation enums and text limit as literals, free of imports for the same reason as
 * `class-enum-values.ts`: the schema layer reads them without reaching for the Prisma client.
 * `repositories/prisma-enum-parity.ts` holds the tuples to the database's enums at compile time.
 */

export const MODERATION_REPORT_REASONS = [
  'copyright',
  'child_sexual_abuse_material',
  'threat_to_life_or_safety',
  'terrorist_content',
  'other_illegal_content',
  'abusive_or_hateful',
  'owner_removal',
  'other',
] as const;

export const MODERATION_REPORT_STATUSES = [
  'open',
  'dismissed',
  'taken_down',
  'content_removed',
  'restored',
] as const;

export type ModerationReportReason = (typeof MODERATION_REPORT_REASONS)[number];
export type ModerationReportStatus = (typeof MODERATION_REPORT_STATUSES)[number];

/** Longest moderator reason, report explanation or dispute text. */
export const MODERATION_TEXT_MAX = 4000;
