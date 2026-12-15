import { obrBindingsRepository } from '../repositories/obr-bindings-repository.js';
import { characterRepository } from '../repositories/character-repository.js';
import { isValidUUID } from '../utils.js';
import { ownsCharacter, type AppSession } from './session.js';

/** Keep requested characters bound to this room or belonging to its attached party. */
export async function filterVisibleCharacterIdsInObrRoom(
  ids: string[],
  roomId: string
): Promise<string[]> {
  const uniqueIds = [...new Set(ids.filter(isValidUUID))];
  if (uniqueIds.length === 0) {
    return [];
  }

  const [bound, partyMembers] = await Promise.all([
    obrBindingsRepository.filterCharacterIdsInRoom(uniqueIds, roomId),
    characterRepository.filterCharacterIdsInRoomParty(uniqueIds, roomId),
  ]);

  const visible = new Set([...bound, ...partyMembers]);
  return uniqueIds.filter((id) => visible.has(id));
}

export async function filterAdditionalVisibleCharacterIdsInObrRoom(
  ids: string[],
  roomId: string
): Promise<string[]> {
  const uniqueIds = [...new Set(ids.filter(isValidUUID))];
  if (uniqueIds.length === 0) {
    return [];
  }
  const partyMembers = await characterRepository.filterCharacterIdsInRoomParty(
    uniqueIds,
    roomId
  );
  const partyMemberSet = new Set(partyMembers);
  return uniqueIds.filter((id) => partyMemberSet.has(id));
}

export async function isCharacterVisibleInObrRoom(
  characterId: string,
  roomId: string
): Promise<boolean> {
  const visible = await filterVisibleCharacterIdsInObrRoom(
    [characterId],
    roomId
  );
  return visible.length > 0;
}

export async function canUseCharacterInObrRoom(
  session: AppSession,
  characterId: string,
  roomId: string
): Promise<boolean> {
  if (!isValidUUID(characterId)) {
    return false;
  }

  const row = await characterRepository.getPartyAccessContext(characterId);
  if (!row) {
    return false;
  }

  if (ownsCharacter(session, row)) {
    return true;
  }
  return isCharacterVisibleInObrRoom(characterId, roomId);
}
