import { fetchCharacterList } from '@/hooks/charactersListQuery';
import { useAuth } from '@/hooks/useAuth';
import { useEffect, useState } from 'react';

/** Links Open Sheet to the visitor's first scvm; reads the session but never starts one. */
export function useSheetEntryId() {
  const { user } = useAuth({ bootstrapAnonymous: false });
  const userId = user?.id ?? null;
  const [entry, setEntry] = useState<{ owner: string; id: string | null }>();

  useEffect(() => {
    // A first visit has no session yet, so the list would only answer 401.
    if (!userId) {
      return;
    }
    let cancelled = false;
    const controller = new AbortController();

    (async () => {
      try {
        const characters = await fetchCharacterList(controller.signal);
        if (!cancelled) {
          setEntry({ owner: userId, id: characters[0]?.id ?? null });
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        if (!cancelled) {
          setEntry(undefined);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [userId]);

  return entry && entry.owner === userId ? entry.id : null;
}
