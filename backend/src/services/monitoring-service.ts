import { forwardEnvelope, type MonitoringResponse } from '../adapters/monitoring-adapter.js';
import { readEnvelopeTarget, type EnvelopeProblem } from '../lib/monitoring-envelope.js';

export type MonitoringForward =
  | { ok: true; response: MonitoringResponse }
  | { ok: false; problem: EnvelopeProblem };

/**
 * Checks one envelope and forwards an accepted one exactly once. A refused
 * envelope never reaches the adapter, so it costs no upstream request. A
 * transport failure is left to reject: the route's 500 path reports it.
 */
export async function forwardMonitoringEnvelope(
  body: unknown,
  upstreamHost: string
): Promise<MonitoringForward> {
  const target = readEnvelopeTarget(body);
  if (typeof target === 'string') {
    return { ok: false, problem: target };
  }
  return { ok: true, response: await forwardEnvelope(target, upstreamHost) };
}
