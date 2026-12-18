import { appHistory } from '@/router/history';
import { useEffect } from 'react';

type CharacterNavigationGuardOptions = {
  enabled: boolean;
  hasPendingEdits: boolean;
  flushBeforeLeaving: () => Promise<boolean>;
};

/**
 * Holds in-app navigation until queued character edits settle and warns
 * before a browser reload while any character has unsaved edits.
 */
export function useCharacterNavigationGuard({
  enabled,
  hasPendingEdits,
  flushBeforeLeaving,
}: CharacterNavigationGuardOptions) {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    return appHistory.block({
      enableBeforeUnload: false,
      blockerFn: async () => !(await flushBeforeLeaving()),
    });
  }, [enabled, flushBeforeLeaving]);

  useEffect(() => {
    if (!hasPendingEdits) {
      return;
    }
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [hasPendingEdits]);
}

export function CharacterNavigationGuard(options: CharacterNavigationGuardOptions) {
    useCharacterNavigationGuard(options);
    return null;
}
