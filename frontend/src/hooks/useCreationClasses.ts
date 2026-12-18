import { useQuery } from '@tanstack/react-query';
import * as Sentry from '@sentry/react';
import { fetchClasses, type ClassList } from '@/api/draft';
import { creationScopeId, STANDALONE_CREATION_SCOPE, type CreationScope } from '@/api/creationScope';
import {
  getApiErrorCode,
  getApiErrorStatus,
  getApiRequestId,
  shouldCaptureClientError,
} from '@/utils/errorUtils';

const CLASS_LOAD_TIMEOUT_MS = 10_000;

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

/** Load fresh choices for this visit. A timed out or cancelled load cannot publish stale classes. */
export function useCreationClasses(
  language: string,
  scope: CreationScope = STANDALONE_CREATION_SCOPE,
  loadTimeoutMs = CLASS_LOAD_TIMEOUT_MS,
) {
  const locale = (language ?? 'en').split('-')[0];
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
  const loadFailed = settled && isError;

  return { list, loadFailed, isLoading: fetchStatus === 'fetching', isPaused, reload: () => void refetch() };
}
