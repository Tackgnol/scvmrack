import { obrBindingsRepository } from '../repositories/obr-bindings-repository.js';
import type { ObrCharacterAccessContext } from '../types/obr-character-access.js';

export async function hasObrPlayerCharacterAccess(
  characterId: string,
  context: ObrCharacterAccessContext | null | undefined
): Promise<boolean> {
  if (!context) {
    return false;
  }

  const binding = await obrBindingsRepository.getPlayerBinding(
    context.roomId,
    context.playerId
  );

  return binding?.characterId === characterId;
}
