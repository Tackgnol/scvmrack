export const classKeys = {
  all: () => ["classes"] as const,
  lists: () => ["classes", "mine"] as const,
  mine: (locale: string) => [...classKeys.lists(), locale] as const,
  one: (id: number) => ["classes", id] as const,
  details: (id: number) => ["classes", "detail", id] as const,
  detail: (id: number, locale: string) => [...classKeys.details(id), locale] as const,
  drafts: () => ["classes", "drafts"] as const,
  draft: (id: number) => ["classes", "drafts", id] as const,
  creationBan: () => ["classes", "creation-ban"] as const,
};
