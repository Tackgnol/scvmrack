import type { FastifyPluginAsync } from 'fastify';
import { badRequest, sendApiError } from '../errors.js';
import { limitMax } from '../http/rate-limits.js';
import type { EnvelopeProblem } from '../lib/monitoring-envelope.js';
import { forwardMonitoringEnvelope, parseProjectIds } from '../services/monitoring-service.js';

/** The wording each refusal keeps. Clients match on the code, not the message. */
const problemMessages: Record<EnvelopeProblem, string> = {
  EMPTY_ENVELOPE: 'Sentry envelope is required',
  INVALID_ENVELOPE_HEADER: 'Sentry envelope header is invalid',
  UNKNOWN_SENTRY_PROJECT: 'Sentry project is not allowed',
};

const tunnel: FastifyPluginAsync = async (fastify): Promise<void> => {
  const upstreamHost = process.env.GLITCHTIP_UPSTREAM;
  if (!upstreamHost) {
    fastify.log.warn(
      'GLITCHTIP_UPSTREAM not set; /api/tunnel route not registered'
    );
    return;
  }

  const { projects: allowedProjects, rejected } = parseProjectIds(process.env.GLITCHTIP_PROJECT_IDS);
  if (rejected.length > 0) {
    fastify.log.warn({ rejected }, 'GLITCHTIP_PROJECT_IDS has non-numeric entries; ignoring them');
  }
  if (allowedProjects.size === 0) {
    fastify.log.warn(
      'GLITCHTIP_PROJECT_IDS names no usable project; /api/tunnel route not registered'
    );
    return;
  }

  fastify.addContentTypeParser(
    'application/x-sentry-envelope',
    { parseAs: 'string' },
    (_req, body, done) => done(null, body)
  );

  fastify.post(
    '/tunnel',
    {
      config: {
        rateLimit: {
          max: limitMax(60),
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const forwarded = await forwardMonitoringEnvelope(request.body, upstreamHost, allowedProjects);
      if (!forwarded.ok) {
        return sendApiError(
          reply,
          request,
          badRequest(forwarded.problem, problemMessages[forwarded.problem])
        );
      }

      return reply
        .code(forwarded.response.status)
        .type(forwarded.response.contentType)
        .send(forwarded.response.body);
    }
  );
};

export default tunnel;
