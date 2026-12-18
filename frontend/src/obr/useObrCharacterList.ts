import { $api, type ApiLocale } from "@/api";
import { type CharacterListItem } from "@/hooks/models";

export function useObrCharacterList(locale: ApiLocale) {
  const charactersQuery = $api.useQuery(
    "get",
    "/api/characters",
    { params: { query: { locale } } },
    { refetchOnMount: "always" },
  );
  const characters: CharacterListItem[] = Array.isArray(charactersQuery.data)
    ? charactersQuery.data
    : [];
  return { characters, isLoading: charactersQuery.isLoading };
}
