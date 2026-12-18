import { authHeaders } from '@/utils/tabSession';
import { getCsrfToken } from '@/api';
import type { paths } from '@/api/schema';

const FEEDBACK_ENDPOINT = '/api/feedback';

function resolveBackendUrl(path: string): string {
  const base = import.meta.env.VITE_BACKEND_URL ?? '';
  return base ? `${base}${path}` : path;
}

type FeedbackReport = paths['/api/feedback']['post']['requestBody']['content']['application/json'];

/**
 * Sends a feedback / unexpected-error report to the backend, which forwards it to
 * GlitchTip server-side. Returns the resulting event id (empty when the backend
 * has no Sentry DSN configured).
 */
export async function sendFeedbackReport(report: FeedbackReport): Promise<string> {
  const token = await getCsrfToken();

  const response = await fetch(resolveBackendUrl(FEEDBACK_ENDPOINT), {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...(token ? { 'x-csrf-token': token } : {}),
    },
    body: JSON.stringify(report),
  });

  if (!response.ok) {
    throw new Error(`Feedback submission failed with status ${response.status}`);
  }

  const data = (await response.json()) as { eventId?: string };
  return data.eventId ?? '';
}
