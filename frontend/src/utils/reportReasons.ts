import type { PublicReportInput } from "@/api/reports";

export type ReportReason = PublicReportInput["reason"];
export const REPORT_REASONS = [
  "copyright",
  "child_sexual_abuse_material",
  "threat_to_life_or_safety",
  "terrorist_content",
  "other_illegal_content",
  "abusive_or_hateful",
  "owner_removal",
  "other",
] as const satisfies readonly ReportReason[];
