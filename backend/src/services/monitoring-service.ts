import { forwardEnvelope, type MonitoringResponse } from '../adapters/monitoring-adapter.js';
import { readEnvelopeTarget, type EnvelopeProblem } from '../lib/monitoring-envelope.js';

/** The projects a deployment tunnels for when `GLITCHTIP_PROJECT_IDS` is unset. */
// 5 = scvmrack_fe, 6 = scvmrack_be, 7 = scvmrack_canary (GlitchTip project ids)
export const DEFAULT_PROJECT_IDS = ['5', '6', '7'];

/**
 * Reads the configured allow list. Only digits are accepted: the project id a DSN carries is
 * interpolated into the upstream path, so a non-numeric entry here would let a crafted envelope
 * reach somewhere else under the GlitchTip host. Entries that are not digits are dropped, and
 * the caller decides what an empty result means.
 */
export function parseProjectIds(raw: string | undefined): {
  projects: Set<string>;
  rejected: string[];
} {
  const configured = (raw ?? '').trim();
  if (configured.length === 0) {
    return { projects: new Set(DEFAULT_PROJECT_IDS), rejected: [] };
  }
  const entries = configured.split(',').map((entry) => entry.trim()).filter((entry) => entry.length > 0);
  const projects = new Set<string>();
  const rejected: string[] = [];
  for (const entry of entries) {
    if (/^[0-9]+$/.test(entry)) {
      projects.add(entry);
    } else {
      rejected.push(entry);
    }
  }
  return { projects, rejected };
}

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
  upstreamHost: string,
  allowedProjects: ReadonlySet<string>
): Promise<MonitoringForward> {
  const target = readEnvelopeTarget(body, allowedProjects);
  if (typeof target === 'string') {
    return { ok: false, problem: target };
  }
  return { ok: true, response: await forwardEnvelope(target, upstreamHost) };
}
