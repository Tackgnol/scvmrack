export const moderationKeys = {
  reports: ["moderation", "reports"] as const,
  log: ["moderation", "log"] as const,
  creationBan: (userId: string) => ["moderation", "creation-ban", userId] as const,
};
