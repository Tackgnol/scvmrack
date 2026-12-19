import {useSessionNavigation} from '@/hooks/useSessionNavigation';
import {
    readRememberedCharacterId,
    writeRememberedCharacterId,
} from '@/preferences/lastCharacter';
import {useCallback, useEffect, useRef, useState} from 'react';

export function useCharacterId() {
    const { getSelectedId, subscribeToSelection, onSelect } = useSessionNavigation();
    const [characterId, setInternalCharacterId] = useState<string | null>(() => getSelectedId());
    const [lastCharacterId, setLastCharacterId] = useState<string | null>(() => {
        const current = getSelectedId();
        return current || readRememberedCharacterId();
    });
    const characterIdRef = useRef(characterId);

    useEffect(() => {
        return subscribeToSelection((nextId) => {
            if (characterIdRef.current !== nextId) {
                characterIdRef.current = nextId;
                setInternalCharacterId(nextId);
            }
            if (nextId) {
                setLastCharacterId((previousId) => {
                    if (previousId === nextId) {
                        return previousId;
                    }
                    writeRememberedCharacterId(nextId);
                    return nextId;
                });
            }
        });
    }, [subscribeToSelection]);

    const setCharacterId = useCallback(async (id: string | null, options?: { ignoreBlocker?: boolean }) => {
        if (id === characterIdRef.current) {
            return;
        }
        characterIdRef.current = id;
        setInternalCharacterId(id);
        setLastCharacterId(id);
        writeRememberedCharacterId(id);
        await onSelect(id, options);
    }, [onSelect]);

    return {
        characterId,
        lastCharacterId,
        setCharacterId
    };
}
