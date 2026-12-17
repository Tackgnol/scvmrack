import type { ClassPoolLocale } from "@/api/classPool";

const party = "party";
const pool = "class-pool";

export const classPoolKeys = {
  pool: (partyId: string, locale: ClassPoolLocale) => [party, partyId, pool, locale] as const,
  isPool: (key: readonly unknown[]) => key[0] === party && key[2] === pool,
};
