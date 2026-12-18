import {useCurrentCharacter} from "@/hooks/useCurrentCharacter.ts";
import { createContext, use, type ComponentType, type ReactNode } from 'react';

type CurrentCharacter = ReturnType<typeof useCurrentCharacter>;
export const CharacterContext = createContext<Omit<CurrentCharacter, 'navigationGuard'> | null>(null);

export function CharacterProvider({ children, Guard }: {
    children: ReactNode;
    Guard: ComponentType<CurrentCharacter['navigationGuard']>;
}) {
    const { navigationGuard, ...character } = useCurrentCharacter();
    return (
        <CharacterContext.Provider value={character}>
            <Guard {...navigationGuard} />
            {children}
        </CharacterContext.Provider>
    );
}

export function useCharacter() {
    const context = use(CharacterContext);
    if (!context) {
        throw new Error('useCharacter must be used within CharacterProvider');
    }
    return context;
}
