import { ensureAnonymousSession } from '@/auth';
import { getUserFacingApiErrorMessage } from '@/utils/errorUtils';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export function useJoinSession() {
  const { t } = useTranslation();
  const [sessionReady, setSessionReady] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setSessionError(null);
    ensureAnonymousSession()
      .then(() => {
        if (!cancelled) {
          setSessionReady(true);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setSessionError(getUserFacingApiErrorMessage(error, t, 'Could not start a session'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  return { sessionReady, sessionError };
}
