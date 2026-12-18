import { useCallback, useSyncExternalStore } from 'react';
import { PartyCharacterGate } from '@/components/organisms/party/PartyCharacterGate';
import { CharacterPage } from '@/pages/CharacterPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { appHistory } from '@/router/history';
import { buildCharacterPath } from '@/router/navigation';

const subscribeToHistory = (onStoreChange: () => void): (() => void) =>
  appHistory.subscribe(() => onStoreChange());

const getPathnameSnapshot = () => appHistory.location?.pathname ?? '/';

function getPartyCharacterParams(pathname: string): {
  partyId: string;
  characterId: string;
} | null {
  const match = pathname.match(/^\/party\/([^/]+)\/character\/([^/]+)/);
  if (!match?.[1] || !match?.[2]) {
    return null;
  }

  return {
    partyId: decodeURIComponent(match[1]),
    characterId: decodeURIComponent(match[2]),
  };
}

export function PartyCharacterPage() {
  const pathname = useSyncExternalStore(
    subscribeToHistory,
    getPathnameSnapshot,
    getPathnameSnapshot,
  );
  const params = getPartyCharacterParams(pathname);

  const handleMembershipLost = useCallback((characterId: string) => {
    // Queued sheet edits must not hold this redirect: it stays on the same character.
    void appHistory.replace(buildCharacterPath(characterId), undefined, {
      ignoreBlocker: true,
    });
  }, []);

  if (!params) {
    return <NotFoundPage seoNoIndex />;
  }

  return (
    <PartyCharacterGate
      partyId={params.partyId}
      characterId={params.characterId}
      onMembershipLost={handleMembershipLost}
    >
      <CharacterPage />
    </PartyCharacterGate>
  );
}
