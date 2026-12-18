import type { ReactNode } from 'react';

export interface CharacterScreenProps {
    pathname: string;
    onPartyCharacter: (partyId: string, characterId: string) => void;
    invalidCharacter: ReactNode;
}
