import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { createRoomParticipationService } from '../../services/room-participation-service.js';
import { sendServiceError } from '../../errors.js';
import {
  RoomParamsSchema,
  RoomBindingParamsSchema,
  RoomBindingBodySchema,
  RoomCardsQuerySchema,
  RoomBindingsResponseSchema,
} from '../../schemas/obr.js';
import { ErrorSchema } from '../../schemas/character.js';
import { roomRouteConfig as config } from './config.js';

type BindingKind = 'player' | 'token';
type BindingParams = { Params: { roomId: string; bindingId: string } };
type SetBinding = BindingParams & {
  Body: { characterId: string; playerId?: string; connectionId?: string };
};

const setBindingOptions = {
  config,
  schema: { params: RoomBindingParamsSchema, body: RoomBindingBodySchema },
};

const clearBindingOptions = {
  config,
  schema: { params: RoomBindingParamsSchema },
};

function updateBinding(
  kind: BindingKind,
  request: FastifyRequest<BindingParams>,
  body?: SetBinding['Body']
) {
  return createRoomParticipationService(request.log).updateBinding({
    roomId: request.params.roomId,
    id: request.params.bindingId,
    kind,
    ...body,
    session: request.appSession,
  });
}

async function setBinding(
  kind: BindingKind,
  request: FastifyRequest<SetBinding>,
  reply: FastifyReply
) {
  const result = await updateBinding(kind, request, request.body);
  if (!result.ok) {
    return sendServiceError(reply, request, result.error);
  }
  return result.value;
}

async function clearBinding(
  kind: BindingKind,
  request: FastifyRequest<BindingParams>,
  reply: FastifyReply
) {
  const result = await updateBinding(kind, request);
  if (!result.ok) {
    return sendServiceError(reply, request, result.error);
  }
  return reply.code(204).send();
}

const bindings: FastifyPluginAsync = async (fastify) => {
  fastify.get<{
    Params: { roomId: string };
    Querystring: { ids?: string; locale?: string };
  }>(
    '/rooms/:roomId/cards',
    {
      config,
      schema: {
        params: RoomParamsSchema,
        querystring: RoomCardsQuerySchema,
      },
    },
    async (request, reply) => {
      const result = await createRoomParticipationService(request.log).cards(
        request.params.roomId,
        (request.query.ids ?? '').split(','),
        request.query.locale ?? 'en'
      );
      if (!result.ok) {
        return sendServiceError(reply, request, result.error);
      }
      return result.value;
    }
  );

  fastify.get<{ Params: { roomId: string } }>(
    '/rooms/:roomId/bindings',
    {
      config,
      schema: {
        params: RoomParamsSchema,
        response: { 200: RoomBindingsResponseSchema, 400: ErrorSchema, 500: ErrorSchema },
      },
    },
    async (request, reply) => {
      const result = await createRoomParticipationService(request.log).read(
        request.params.roomId,
        request.appSession
      );
      if (!result.ok) {
        return sendServiceError(reply, request, result.error);
      }
      return {
        roomId: request.params.roomId,
        players: result.value.players,
        tokens: result.value.tokens,
      };
    }
  );

  fastify.put<SetBinding>(
    '/rooms/:roomId/players/:bindingId/character',
    setBindingOptions,
    (request, reply) => setBinding('player', request, reply)
  );
  fastify.delete<BindingParams>(
    '/rooms/:roomId/players/:bindingId/character',
    clearBindingOptions,
    (request, reply) => clearBinding('player', request, reply)
  );
  fastify.put<SetBinding>(
    '/rooms/:roomId/tokens/:bindingId/character',
    setBindingOptions,
    (request, reply) => setBinding('token', request, reply)
  );
  fastify.delete<BindingParams>(
    '/rooms/:roomId/tokens/:bindingId/character',
    clearBindingOptions,
    (request, reply) => clearBinding('token', request, reply)
  );
};
export default bindings;
