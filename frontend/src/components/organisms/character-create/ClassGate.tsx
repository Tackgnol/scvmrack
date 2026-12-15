import { Alert, Box, Button, ButtonBase, CircularProgress, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import * as Sentry from '@sentry/react';
import { fetchClasses, type ClassList } from '@/api/draft';
import { creationScopeId, STANDALONE_CREATION_SCOPE, type CreationScope } from '@/api/creationScope';
import type { StartChoice } from '@/hooks/useCharacterDraft';
import { classGateStyles as styles } from '@/theme/createStyles';
import d20Icon from '@/assets/D20.svg';
import {
  getApiErrorCode,
  getApiErrorStatus,
  getApiRequestId,
  shouldCaptureClientError,
} from '@/utils/errorUtils';

const CLASS_LOAD_TIMEOUT_MS = 10_000;

type ClassGateProps = {
  onPick: (choice: StartChoice) => void;
  busy: boolean;
  scope?: CreationScope;
  /** Override for tests; defaults to 10 seconds. */
  loadTimeoutMs?: number;
};

async function loadClassesWithTimeout(
  locale: string,
  scope: CreationScope,
  querySignal: AbortSignal,
  timeoutMs: number,
): Promise<ClassList> {
  const controller = new AbortController();
  let timedOut = false;

  const abortFromQuery = () => {
    controller.abort();
  };
  if (querySignal.aborted) {
    controller.abort();
  } else {
    querySignal.addEventListener('abort', abortFromQuery, { once: true });
  }

  let timeoutId = 0;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new Error('Class catalog request timed out'));
    }, timeoutMs);
  });

  try {
    const requestPromise = fetchClasses(locale, controller.signal, scope);
    // Avoid unhandled rejection if the timeout settles the race before the aborted fetch rejects.
    void requestPromise.catch(() => {});
    return await Promise.race([requestPromise, timeoutPromise]);
  } catch (e) {
    if (querySignal.aborted || (e instanceof DOMException && e.name === 'AbortError' && !timedOut)) {
      throw e;
    }

    const error = timedOut ? new Error('Class catalog request timed out') : e;
    if (shouldCaptureClientError(error)) {
      Sentry.captureException(error, {
        tags: {
          source: 'class_gate',
          operation: 'load_classes',
        },
        extra: {
          locale,
          status: getApiErrorStatus(e),
          code: getApiErrorCode(e),
          requestId: getApiRequestId(e),
          timedOut,
        },
      });
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
    querySignal.removeEventListener('abort', abortFromQuery);
  }
}

export function ClassGate({
  onPick,
  busy,
  scope = STANDALONE_CREATION_SCOPE,
  loadTimeoutMs = CLASS_LOAD_TIMEOUT_MS,
}: ClassGateProps) {
  const { t, i18n } = useTranslation();
  const locale = (i18n.language ?? 'en').split('-')[0];
  const scopeId = creationScopeId(scope) ?? '';

  // Keyed on primitive locale + scope values (never `t` or object identity) so i18n
  // warm-up or re-renders never abort and restart an in-flight class fetch.
  const { data, fetchStatus, isError, isFetchedAfterMount, isPaused, isSuccess, refetch } = useQuery({
    queryKey: ['characters', 'classes', locale, scope.kind, scopeId],
    queryFn: ({ signal }) => loadClassesWithTimeout(locale, scope, signal, loadTimeoutMs),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
    refetchOnWindowFocus: false,
    meta: { skipGlobalErrorCapture: true },
  });

  // Never show cached choices from an earlier mount (e.g. after returning from CLASS_NOT_AVAILABLE)
  // until this gate's own request succeeds.
  const settled = isFetchedAfterMount && fetchStatus === 'idle';
  const list = settled && isSuccess ? data : null;
  const classes = list?.classes ?? null;
  const loadFailed = settled && isError;

  return (
    <Box sx={styles.root}>
      <Box component="section" sx={styles.intro}>
        <Typography component="span" sx={styles.kicker}>
          {t('create.classGateKicker', 'Character creation')}
        </Typography>
        <Typography component="h1" sx={styles.title}>
          {t('create.chooseClass', 'Choose your misery')}
        </Typography>
        <Typography sx={styles.hint}>
          {list && !list.classlessEnabled
            ? t('create.chooseClassHintNoClassless', 'Pick a class or let the dice decide.')
            : t('create.chooseClassHint', 'Pick a class, go classless, or let the dice decide.')}
        </Typography>
      </Box>

      {isPaused && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {t('create.classLoadOffline', "You're offline. Classes will load when you reconnect.")}
        </Alert>
      )}
      {loadFailed && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {t('create.classLoadError', 'Failed to load classes')}
          <Button
            color="inherit"
            size="small"
            onClick={() => void refetch()}
            sx={{ ml: 1 }}
          >
            {t('common.retry', 'Retry')}
          </Button>
        </Alert>
      )}
      {fetchStatus === 'fetching' && (
        <Box sx={styles.loading}>
          <CircularProgress color="inherit" />
        </Box>
      )}

      {classes && (
        <Box sx={styles.chooser}>
          <Box sx={styles.grid}>
            {classes.map((cls) => (
              <ButtonBase
                key={cls.id}
                data-testid={`class-gate-class-${cls.id}`}
                disabled={busy}
                onClick={() => onPick({ classId: cls.id })}
                sx={styles.card}
              >
                <Typography component="span" sx={styles.cardTitle}>{cls.name}</Typography>
                {cls.description && (
                  <Typography component="span" sx={styles.cardDescription}>
                    {cls.description}
                  </Typography>
                )}
              </ButtonBase>
            ))}
          </Box>
          <Box sx={styles.actions}>
            <ButtonBase
              data-testid="class-gate-random"
              disabled={busy}
              onClick={() => onPick({})}
              sx={{ ...styles.card, ...styles.specialCard, ...styles.random }}
            >
              <Box sx={styles.randomMark} data-testid="class-gate-random-mark" aria-hidden="true">
                <Box component="img" src={d20Icon} alt="" />
              </Box>
              <Typography component="span" sx={styles.specialTitle}>
                {t('create.randomClass', 'Random')}
              </Typography>
              <Typography component="span" sx={styles.specialDescription}>
                {t('create.randomClassHint', 'Let the dice choose the first wound.')}
              </Typography>
            </ButtonBase>
            {list?.classlessEnabled && (
              <ButtonBase
                data-testid="class-gate-classless"
                disabled={busy}
                onClick={() => onPick({ classless: true })}
                sx={{ ...styles.card, ...styles.specialCard, ...styles.special }}
              >
                <Typography component="span" sx={styles.specialTitle}>
                  {t('create.classless', 'Classless Scvm')}
                </Typography>
                <Typography component="span" sx={styles.specialDescription}>
                  {t('create.classlessHint', 'No class. No abilities. Just you and the dark.')}
                </Typography>
              </ButtonBase>
            )}
          </Box>
        </Box>
      )}
    </Box>
  );
}
