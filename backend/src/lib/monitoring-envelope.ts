// 5 = scvmrack_fe, 6 = scvmrack_be, 7 = scvmrack_canary (GlitchTip project ids)
const ALLOWED_PROJECTS = new Set(['5', '6', '7']);

/** Where an accepted envelope goes, and the envelope to send there. */
export type EnvelopeTarget = {
  projectId: string;
  sentryKey: string;
  envelope: string;
};

/** Why an envelope was refused locally. The route owns each code's wording. */
export type EnvelopeProblem =
  | 'EMPTY_ENVELOPE'
  | 'INVALID_ENVELOPE_HEADER'
  | 'UNKNOWN_SENTRY_PROJECT';

/**
 * Reads the DSN out of an envelope's first line and checks the project against
 * the allow list. Returns only a problem code for a refusal, never any part of
 * the envelope or the DSN key, so a caller cannot log either by accident.
 */
export function readEnvelopeTarget(body: unknown): EnvelopeTarget | EnvelopeProblem {
  if (typeof body !== 'string' || body.length === 0) {
    return 'EMPTY_ENVELOPE';
  }

  const headerLine = body.split('\n', 1)[0];
  let projectId: string;
  let sentryKey: string;
  try {
    const header = JSON.parse(headerLine) as { dsn?: unknown };
    if (typeof header.dsn !== 'string') {
      throw new Error('no dsn');
    }
    const dsnUrl = new URL(header.dsn);
    projectId = dsnUrl.pathname.replace(/^\/+/, '');
    sentryKey = dsnUrl.username;
    if (!sentryKey) {
      throw new Error('no key');
    }
  } catch {
    return 'INVALID_ENVELOPE_HEADER';
  }

  if (!ALLOWED_PROJECTS.has(projectId)) {
    return 'UNKNOWN_SENTRY_PROJECT';
  }
  return { projectId, sentryKey, envelope: body };
}
