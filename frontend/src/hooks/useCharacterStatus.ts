import { useCharacter } from '@/CharacterContext/CharacterContext';

export function useCharacterStatus() {
  const {
    character, characterId, lastCharacterId,
    isSaving, saveFailed, retrySave, validationIssues,
  } = useCharacter();
  return {
    characterId, lastCharacterId, isSaving, saveFailed, retrySave, validationIssues,
    selected: Boolean(character?.id && character.id === characterId),
    miseryCount: character?.miseryCount,
  };
}

export function useSheetDetails() {
  const { character, isAuthenticated, locale } = useCharacter();
  return {
    id: character?.id, equipment: character?.equipment ?? [],
    hasBackpack: Boolean(character?.storage?.length), isAuthenticated, locale,
  };
}
