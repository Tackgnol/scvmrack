import type { EnvelopeTarget } from '../lib/monitoring-envelope.js';

/** The upstream answer, kept as it came so the route can forward it verbatim. */
export type MonitoringResponse = {
  status: number;
  contentType: string;
  body: string;
};

/**
 * The only outbound monitoring request in the backend. It sends the envelope
 * once and reports whatever came back, a 429 included — there is no retry here
 * and none belongs here, because the browser transport owns that decision.
 * A transport failure rejects, which the route surfaces as a 500.
 */
export async function forwardEnvelope(
  target: EnvelopeTarget,
  upstreamHost: string
): Promise<MonitoringResponse> {
  const upstream = `${upstreamHost.replace(/\/+$/, '')}/api/${target.projectId}/envelope/`;
  const response = await fetch(upstream, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-sentry-envelope',
      'x-sentry-auth': `Sentry sentry_version=7, sentry_key=${target.sentryKey}, sentry_client=scvmrack-tunnel/1.0`,
    },
    body: target.envelope,
  });

  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? 'application/json',
    body: await response.text(),
  };
}
