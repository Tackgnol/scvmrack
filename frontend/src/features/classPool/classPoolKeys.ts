import type { ClassPoolLocale } from "@/api/classPool";

const party = "party";
const pool = "class-pool";
const forParty = (partyId: string) => [party, partyId, pool] as const;

export const classPoolKeys = {
  forParty,
  pool: (partyId: string, locale: ClassPoolLocale) => [...forParty(partyId), locale] as const,
  isPool: (key: readonly unknown[]) => key[0] === party && key[2] === pool,
};
