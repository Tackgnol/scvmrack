import { useState } from 'react';
import { sendFeedbackReport } from '@/api/feedback';
import { trackEvent } from '@/analytics/googleAnalytics';
import {
  getApiErrorCode,
  getApiErrorStatus,
  getApiRequestId,
} from '@/utils/errorUtils';

export type FeedbackDialogKind = 'feedback' | 'error';

export type FeedbackContext = Record<
  string,
  string | number | boolean | null | undefined
>;

type FeedbackFormOptions = {
  open: boolean;
  kind: FeedbackDialogKind;
  error?: unknown;
  context?: FeedbackContext;
  source?: string;
  onClose: () => void;
  onSubmitted?: (eventId: string) => void;
};

type FeedbackFormState = {
  open: boolean;
  kind: FeedbackDialogKind;
  error: unknown;
  message: string;
  isSending: boolean;
  sendFailed: boolean;
};

function cleanedContext(context?: FeedbackContext): Record<string, unknown> {
  if (!context) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(context).filter(([, value]) => value !== undefined)
  );
}

function feedbackTags(kind: FeedbackDialogKind, context?: FeedbackContext) {
  const cleaned = cleanedContext(context);
  return {
    feedback_kind: kind,
    feedback_source: String(cleaned.source ?? kind),
    ...(cleaned.status ? { http_status: String(cleaned.status) } : {}),
    ...(cleaned.code ? { api_code: String(cleaned.code) } : {}),
  };
}

function serializeError(error: unknown) {
  if (error === undefined || error === null) {
    return undefined;
  }

  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack };
  }

  if (typeof error === 'object') {
    const record = error as Record<string, unknown>;
    const message =
      typeof record.message === 'string' ? record.message : JSON.stringify(record);
    return { message: message.slice(0, 2000) };
  }

  return { message: String(error).slice(0, 2000) };
}

/** Submit one report per attempt. Failed sends keep the user's message for a manual retry. */
export function useFeedbackForm({
  open,
  kind,
  error,
  context,
  source,
  onClose,
  onSubmitted,
}: FeedbackFormOptions) {
  const [formState, setFormState] = useState<FeedbackFormState>(() => ({
    open,
    kind,
    error,
    message: '',
    isSending: false,
    sendFailed: false,
  }));

  if (
    formState.open !== open ||
    formState.kind !== kind ||
    formState.error !== error
  ) {
    setFormState({
      open,
      kind,
      error,
      message: open ? '' : formState.message,
      isSending: open ? false : formState.isSending,
      sendFailed: open ? false : formState.sendFailed,
    });
  }

  const { message, isSending, sendFailed } = formState;

  const setMessage = (nextMessage: string) => {
    setFormState((previous) => ({
      ...previous,
      message: nextMessage,
    }));
  };

  const setIsSending = (nextIsSending: boolean) => {
    setFormState((previous) => ({
      ...previous,
      isSending: nextIsSending,
      ...(nextIsSending ? { sendFailed: false } : {}),
    }));
  };

  const setSendFailed = () => {
    setFormState((previous) => ({
      ...previous,
      isSending: false,
      sendFailed: true,
    }));
  };

  const enrichedContext: FeedbackContext = {
    ...context,
    status: context?.status ?? getApiErrorStatus(error),
    code: context?.code ?? getApiErrorCode(error),
    requestId: context?.requestId ?? getApiRequestId(error),
    url: context?.url ?? window.location.href,
  };

  const handleSubmit = async () => {
    const trimmed = message.trim();
    if (!trimmed || isSending) {
      return;
    }

    setIsSending(true);

    const contextPayload = cleanedContext(enrichedContext);
    const reportSource =
      source ?? (kind === 'error' ? 'unexpected_error_dialog' : 'feedback_form');

    try {
      const feedbackEventId = await sendFeedbackReport({
        kind,
        message: trimmed,
        source: reportSource,
        url: String(contextPayload.url ?? window.location.href),
        context: contextPayload,
        tags: feedbackTags(kind, enrichedContext),
        error: kind === 'error' ? serializeError(error) : undefined,
      });

      trackEvent('feedback_submitted', {
        kind,
        source: reportSource,
      });

      onSubmitted?.(feedbackEventId);
      onClose();
    } catch (submitError) {
      // Keep the dialog open so the user can retry; surface details for debugging.
      console.error('Failed to send feedback report', submitError);
      setSendFailed();
    }
  };

  return { message, setMessage, isSending, sendFailed, handleSubmit };
}
