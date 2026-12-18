import { useCharacterNavigationGuard, type CharacterNavigationGuardOptions } from './useCharacterNavigationGuard';

export function CharacterNavigationGuard(options: CharacterNavigationGuardOptions) {
    useCharacterNavigationGuard(options);
    return null;
}
