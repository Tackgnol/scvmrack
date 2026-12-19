import { JoinForge } from '@/components/organisms/JoinForge/JoinForge';
import type { CharacterResponse } from '@/hooks/models';
import { appHistory } from '@/router/history';
import { getJoinToken } from '@/utils/joinToken';
import { useSyncExternalStore } from 'react';

const subscribeToHistory = (onStoreChange: () => void): (() => void) =>
  appHistory.subscribe(() => onStoreChange());

const getPathnameSnapshot = () => appHistory.location?.pathname ?? '/';

const handleCreated = (character: CharacterResponse) => {
  if (!character.id) {
    return;
  }
  void appHistory.push(
    character.partyId
      ? `/party/${character.partyId}/character/${character.id}`
      : `/character/${character.id}`,
  );
};

export function JoinForgePage() {
  const pathname = useSyncExternalStore(subscribeToHistory, getPathnameSnapshot, getPathnameSnapshot);
  const token = getJoinToken(pathname);
  return (
    <JoinForge
      key={token}
      token={token}
      pathname={pathname}
      onCreated={handleCreated}
      onBack={inviteToken => appHistory.push('/join/' + inviteToken)}
    />
  );
}
