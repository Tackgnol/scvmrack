import { CharacterScreen } from '@/components/organisms/CharacterScreen/CharacterScreen';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { appHistory } from '@/router/history';
import { buildPartyCharacterPath } from '@/router/navigation';
import { useSyncExternalStore } from 'react';

const subscribeToHistory = (onStoreChange: () => void): (() => void) =>
    appHistory.subscribe(() => onStoreChange());

// Snapshot primitive strings, not the mutable location object: useSyncExternalStore
// needs a stable snapshot, and stable strings keep the effects below reactive.
const getPathnameSnapshot = () => appHistory.location?.pathname ?? '/';

function openPartyCharacter(partyId: string, characterId: string) {
    void appHistory.replace(buildPartyCharacterPath(partyId, characterId));
}

export function CharacterPage() {
    const pathname = useSyncExternalStore(subscribeToHistory, getPathnameSnapshot, getPathnameSnapshot);
    return (
        <CharacterScreen
            pathname={pathname}
            onPartyCharacter={openPartyCharacter}
            invalidCharacter={<NotFoundPage seoNoIndex />}
        />
    );
}
