import { client, type ApiLocale } from "@/api";
import { unwrapApiResult } from "@/api/clientResult";
import type { CharacterResponse } from "@/hooks/models";
import { getApiLocale } from "@/hooks/utils";
import { STANDALONE_CREATION_SCOPE, type CreationScope } from "./creationScope";

const DRAFT_SECTIONS = [
  "name",
  "stats",
  "omens",
  "silver",
  "origin",
  "abilities",
  "gear",
  "personality",
] as const;

export type DraftSection = (typeof DRAFT_SECTIONS)[number];
export type SectionSeeds = Record<DraftSection, string>;
export type AbilityStat = "strength" | "agility" | "presence" | "toughness";

export type ClasslessStatOption = {
  ability: AbilityStat;
  dice: number[];
  minTotal: number;
  maxTotal: number;
  selected: boolean;
};

export type CharacterDraft = {
  classId: number | null;
  classless: boolean;
  name?: string;
  dropLowestAbilities?: AbilityStat[];
  seeds: SectionSeeds;
};

export type DraftResponse = {
  draft: CharacterDraft;
  preview: CharacterResponse;
  classlessStatOptions?: ClasslessStatOption[];
};

export type ClassSummary = {
  id: number;
  name: string | null;
  description: string | null;
};

/** The classes a roll may use, and whether it may go classless instead. */
export type ClassList = { classes: ClassSummary[]; classlessEnabled: boolean };

type CreationQuery = {
  locale: ApiLocale;
  invite?: string;
  obrRoom?: string;
  obrPlayer?: string;
};

/** Query parameters for a creation call: the locale, plus its party or Owlbear room scope. */
function creationQuery(locale: string, scope: CreationScope, includePlayer = true): CreationQuery {
  const apiLocale = getApiLocale(locale);
  switch (scope.kind) {
    case "standalone":
      return { locale: apiLocale };
    case "party-invite":
      return { locale: apiLocale, invite: scope.inviteToken };
    case "obr-room": {
      if (includePlayer && scope.playerId) {
        return { locale: apiLocale, obrRoom: scope.roomId, obrPlayer: scope.playerId };
      }
      return { locale: apiLocale, obrRoom: scope.roomId };
    }
  }
}

export async function createDraft(
  input: {
    classId?: number | null;
    classless?: boolean;
    name?: string;
    dropLowestAbilities?: AbilityStat[];
    seeds?: SectionSeeds;
  },
  locale: string,
  signal?: AbortSignal,
  scope: CreationScope = STANDALONE_CREATION_SCOPE,
): Promise<DraftResponse> {
  const data = await unwrapApiResult(
    client.POST("/api/characters/draft", {
      params: { query: creationQuery(locale, scope) },
      body: input,
      signal,
    }),
    "Failed to roll a draft",
    { signal, requireData: true },
  );
  // shortcut: the preview schema marks every field optional while the sheet's Character type doesn't.
  return data as DraftResponse;
}

export async function rerollDraftSection(
  draft: CharacterDraft,
  section: DraftSection,
  locale: string,
  signal?: AbortSignal,
  scope: CreationScope = STANDALONE_CREATION_SCOPE,
): Promise<DraftResponse> {
  const data = await unwrapApiResult(
    client.POST("/api/characters/draft/reroll/{section}", {
      params: { path: { section }, query: creationQuery(locale, scope) },
      body: { draft },
      signal,
    }),
    "Failed to re-roll",
    { signal, requireData: true },
  );
  return data as DraftResponse;
}

export async function confirmDraft(
  draft: CharacterDraft,
  locale: string,
  signal?: AbortSignal,
  replace = false,
  scope: CreationScope = STANDALONE_CREATION_SCOPE,
): Promise<CharacterResponse> {
  const data = await unwrapApiResult(
    client.POST("/api/characters/new", {
      params: { query: creationQuery(locale, scope) },
      body: replace ? { draft, replace: true } : { draft },
      signal,
    }),
    "Failed to create character",
    { signal, requireData: true },
  );
  return data as CharacterResponse;
}

export async function fetchClasses(
  locale: string,
  signal?: AbortSignal,
  scope: CreationScope = STANDALONE_CREATION_SCOPE,
): Promise<ClassList> {
  const data = await unwrapApiResult(
    client.GET("/api/characters/classes", {
      params: { query: creationQuery(locale, scope, false) },
      signal,
    }),
    "Failed to load classes",
    { signal, requireData: true },
  );
  return data as ClassList;
}
