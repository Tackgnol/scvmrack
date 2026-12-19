import { useCharacterNavigationGuard, type CharacterNavigationGuardOptions } from '@/router/useCharacterNavigationGuard';

export function CharacterNavigationGuard(options: CharacterNavigationGuardOptions) {
    useCharacterNavigationGuard(options);
    return null;
}
