import crypto from 'node:crypto';
import { publishCharacterUpdates } from './character-events.js';
import {
  partyRepository,
  type PartyMemberRow,
  type PartyRow,
  type PartyWithMembers,
} from '../repositories/party-repository.js';
import { isValidUUID } from '../utils.js';
import {
  ApiHttpError,
  apiError,
  badRequest,
  characterAccessDenied,
  notFound,
  unauthorized,
} from '../errors.js';
import {
  fail,
  ok,
  unexpected,
  type ServiceLogger,
  type ServiceResult,
} from './result.js';
import type { PartyEventBus } from '../plugins/party-bus.js';
import {
  isGm,
  ownsCharacter,
  sessionUserId,
  type AppSession,
} from './session.js';

export type { AppSession } from './session.js';
import {
  PARTY_MAX_MEMBERS,
  createPartyMembership,
  ownerCannotJoin,
} from './party-membership.js';
import { characterRepository } from '../repositories/character-repository.js';
import { defaultPoolLineageIds } from './party-class-pool-service.js';
import { createRoomParticipationService } from './room-participation-service.js';

const OBR_ROOM_SYSTEM_OWNER_ID = 'system:obr-room';
const OBR_ROOM_SYSTEM_OWNER_EMAIL = 'obr-room@system.scvmrack.local';

function newInviteToken(): string {
  return crypto.randomBytes(16).toString('base64url');
}

function invitePathFor(token: string): string {
  return `/join/${token}`;
}

function partyNameOrDefault(name: string | null | undefined): string {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  return trimmed.length > 0 ? trimmed : 'Untitled Warband';
}

export type PartyMemberPayload = {
  characterId: string;
  name: string;
  classId: number | null;
  currentHp: number;
  maxHp: number;
  miseryCount: number;
  joinedAt: Date | null;
  owned: boolean;
  /** Set when the scvm plays an older version than its lineage's newest one. */
  olderRules: { version: number; latestVersion: number } | null;
};

export type PartyManageViewPayload = {
  id: string;
  name: string;
  role: 'gm';
  inviteToken: string;
  invitePath: string;
  memberCount: number;
  maxMembers: number;
  members: PartyMemberPayload[];
  createdAt: Date;
  updatedAt: Date;
};

export type PartyReadViewPayload = Omit<
  PartyManageViewPayload,
  'role' | 'inviteToken' | 'invitePath'
> & {
  role: 'member';
};

export type PartyDetailPayload = PartyManageViewPayload | PartyReadViewPayload;

/** Everything the SSE transport needs to open one party stream, and nothing else. */
export type PartyStreamPayload = {
  /** Character ids the presence snapshot covers, in join order. */
  characterIds: string[];
  /** The character whose presence this connection holds; null for a GM. */
  presenceCharacterId: string | null;
};

export type PartyInviteSummaryPayload = {
  id: string;
  name: string;
  maxMembers: number;
};

function toMemberPayload(
  member: PartyMemberRow,
  session: AppSession,
  classVersions: ReadonlyMap<number, { version: number; latestVersion: number }>
): PartyMemberPayload {
  const versions =
    member.classId === null ? undefined : classVersions.get(member.classId);
  return {
    characterId: member.id,
    name: member.name,
    classId: member.classId,
    currentHp: member.currentHp,
    maxHp: member.maxHp,
    miseryCount: member.miseryCount,
    joinedAt: member.joinedAt,
    owned: ownsCharacter(session, member),
    olderRules:
      versions && versions.version < versions.latestVersion ? versions : null,
  };
}

async function memberPayloads(
  party: PartyWithMembers,
  session: AppSession
): Promise<PartyMemberPayload[]> {
  const classVersions = await partyRepository.findClassVersions(
    party.members.flatMap((member) =>
      member.classId === null ? [] : [member.classId]
    )
  );
  return party.members.map((member) =>
    toMemberPayload(member, session, classVersions)
  );
}

async function manageView(
  party: PartyWithMembers,
  session: AppSession
): Promise<PartyManageViewPayload> {
  return {
    id: party.id,
    name: party.name,
    role: 'gm' as const,
    inviteToken: party.inviteToken,
    invitePath: invitePathFor(party.inviteToken),
    memberCount: party.members.length,
    maxMembers: PARTY_MAX_MEMBERS,
    members: await memberPayloads(party, session),
    createdAt: party.createdAt,
    updatedAt: party.updatedAt,
  };
}

async function readView(
  party: PartyWithMembers,
  session: AppSession
): Promise<PartyReadViewPayload> {
  return {
    id: party.id,
    name: party.name,
    role: 'member' as const,
    memberCount: party.members.length,
    maxMembers: PARTY_MAX_MEMBERS,
    members: await memberPayloads(party, session),
    createdAt: party.createdAt,
    updatedAt: party.updatedAt,
  };
}

/** Read view of a party that was just created and has no members yet. */
function newPartyReadView(party: PartyRow): PartyReadViewPayload {
  return {
    id: party.id,
    name: party.name,
    role: 'member' as const,
    memberCount: 0,
    maxMembers: PARTY_MAX_MEMBERS,
    members: [],
    createdAt: party.createdAt,
    updatedAt: party.updatedAt,
  };
}

/** GM view of a party that was just created and has no members yet. */
function newPartyManageView(party: PartyRow): PartyManageViewPayload {
  return {
    ...newPartyReadView(party),
    role: 'gm' as const,
    inviteToken: party.inviteToken,
    invitePath: invitePathFor(party.inviteToken),
  };
}

async function takeOverEmptySystemRoomParty(
  systemPartyId: string,
  targetPartyId: string,
  obrRoomId: string
): Promise<boolean> {
  // Re-checked under the seat locks of both parties and the room, so a scvm
  // forged into the system party meanwhile keeps it, and neither side deadlocks.
  return partyRepository.roomTransaction(
    { partyIds: [systemPartyId, targetPartyId], roomId: obrRoomId },
    async (ops) => {
      const roomParty = await ops.findRoomParty(obrRoomId);
      if (
        !roomParty ||
        roomParty.id !== systemPartyId ||
        roomParty.ownerUserId !== OBR_ROOM_SYSTEM_OWNER_ID ||
        roomParty._count.members > 0
      ) {
        return false;
      }
      await ops.deleteParty(roomParty.id);
      await ops.setPartyRoom(targetPartyId, obrRoomId);
      return true;
    }
  );
}

/**
 * Party business logic. Returns a stable {@link ServiceResult}: known failures
 * (auth, ownership, validation, not-found, conflict, gone) are returned as
 * `ApiHttpError` values; unexpected failures are mapped to a 5xx after logging.
 * Join, replace, leave and kick check access here and change the seat through
 * the party membership module, which publishes their roster events.
 */
export function createPartyService(
  log: ServiceLogger,
  partyBus?: PartyEventBus
) {
  const membership = createPartyMembership(partyBus);

  /**
   * Resolve a party the caller must own. Returns an `ApiHttpError` for any
   * failure (invalid id, no session, not found, not owner) or `null` when the
   * caller owns it. Owner-only operations never leak the existence of a party
   * the caller doesn't own — both missing and not-owned collapse to 404.
   */
  async function ensureOwner(
    session: AppSession,
    id: string
  ): Promise<ApiHttpError | null> {
    if (!isValidUUID(id)) {
      return badRequest('INVALID_PARTY_ID', 'Invalid party ID');
    }
    const userId = sessionUserId(session);
    if (!userId) {
      return unauthorized();
    }
    const party = await partyRepository.getPartyById(id);
    if (!party || party.ownerUserId !== userId) {
      return notFound('PARTY_NOT_FOUND', 'Party not found');
    }
    return null;
  }

  async function removePartyMember(
    input: { session: AppSession; id: string; characterId: string },
    reason: 'left' | 'kicked'
  ): Promise<ServiceResult<void>> {
    const party = await partyRepository.getPartyById(input.id);
    if (party?.obrRoomId) {
      const result = await createRoomParticipationService(log, partyBus).remove(
        {
          session: input.session,
          roomId: party.obrRoomId,
          characterId: input.characterId,
          operationId: crypto.randomUUID(),
          expectedPartyId: input.id,
          reason,
        }
      );
      return result.ok ? ok(undefined) : result;
    }
    await membership.giveUpSeat({
      partyId: input.id,
      characterId: input.characterId,
      reason,
    });
    return ok(undefined);
  }

  return {
    maxMembers: PARTY_MAX_MEMBERS,

    async createParty(input: {
      session: AppSession;
      name?: string | null;
    }): Promise<ServiceResult<PartyManageViewPayload>> {
      if (!isGm(input.session)) {
        return fail(unauthorized());
      }
      const ownerUserId = sessionUserId(input.session) as string;

      const name = partyNameOrDefault(input.name);

      try {
        const party = await partyRepository.createParty({
          ownerUserId,
          name,
          inviteToken: newInviteToken(),
          poolLineageIds: await defaultPoolLineageIds(),
        });
        return ok(newPartyManageView(party));
      } catch (err) {
        return fail(
          unexpected(log, err, 'PARTY_CREATE_FAILED', 'Failed to create party')
        );
      }
    },

    async promoteRoom(input: {
      session: AppSession;
      obrRoomId: string;
      name?: string | null;
    }): Promise<ServiceResult<PartyDetailPayload>> {
      const obrRoomId =
        typeof input.obrRoomId === 'string' ? input.obrRoomId.trim() : '';
      if (obrRoomId.length === 0) {
        return fail(
          badRequest('INVALID_OBR_ROOM_ID', 'Owlbear room ID is required')
        );
      }

      const ownerUserId = isGm(input.session)
        ? (sessionUserId(input.session) as string)
        : OBR_ROOM_SYSTEM_OWNER_ID;
      const name = partyNameOrDefault(input.name);

      try {
        const existing = await partyRepository.getPartyByObrRoomId(obrRoomId);
        if (existing) {
          const userId = sessionUserId(input.session);
          if (userId && existing.ownerUserId === userId) {
            return ok(await manageView(existing, input.session));
          }
          // A signed-in GM adopts a party that was auto-created for the room
          // (system owner) so anonymous auto-setup has an upgrade path.
          if (
            isGm(input.session) &&
            existing.ownerUserId === OBR_ROOM_SYSTEM_OWNER_ID
          ) {
            await partyRepository.setPartyOwner(existing.id, userId as string);
            return ok(
              await manageView(
                { ...existing, ownerUserId: userId as string },
                input.session
              )
            );
          }
          // Room-trust callers can use the board but never see the invite token.
          return ok(await readView(existing, input.session));
        }

        if (ownerUserId === OBR_ROOM_SYSTEM_OWNER_ID) {
          await partyRepository.ensureSystemUser({
            id: OBR_ROOM_SYSTEM_OWNER_ID,
            name: 'Owlbear Room',
            email: OBR_ROOM_SYSTEM_OWNER_EMAIL,
          });
        }

        const party = await partyRepository.createParty({
          ownerUserId,
          name,
          inviteToken: newInviteToken(),
          obrRoomId,
          poolLineageIds: await defaultPoolLineageIds(),
        });

        // System-owned auto-setup: whichever OBR client races to /promote
        // first (not necessarily the GM) never sees the invite token. A
        // signed-in GM claims it via the `existing` branch above.
        if (ownerUserId === OBR_ROOM_SYSTEM_OWNER_ID) {
          return ok(newPartyReadView(party));
        }

        return ok(newPartyManageView(party));
      } catch (err) {
        return fail(
          unexpected(
            log,
            err,
            'PARTY_PROMOTE_FAILED',
            'Failed to promote Owlbear room'
          )
        );
      }
    },

    async attachRoom(input: {
      session: AppSession;
      id: string;
      obrRoomId: string;
    }): Promise<ServiceResult<{ id: string; obrRoomId: string }>> {
      const denied = await ensureOwner(input.session, input.id);
      if (denied) {
        return fail(denied);
      }
      const obrRoomId =
        typeof input.obrRoomId === 'string' ? input.obrRoomId.trim() : '';
      if (obrRoomId.length === 0) {
        return fail(
          badRequest('INVALID_OBR_ROOM_ID', 'Owlbear room ID is required')
        );
      }

      try {
        const existing = await partyRepository.getPartyByObrRoomId(obrRoomId);
        if (!existing) {
          // Unique index on obrRoomId backstops concurrent attaches (P2002 → 409).
          await partyRepository.setPartyObrRoom(input.id, obrRoomId);
          return ok({ id: input.id, obrRoomId });
        }
        if (existing.id === input.id) {
          return ok({ id: input.id, obrRoomId });
        }

        if (existing.ownerUserId === OBR_ROOM_SYSTEM_OWNER_ID) {
          if (existing.members.length > 0) {
            return fail(
              apiError(
                409,
                'ROOM_PARTY_HAS_MEMBERS',
                "Players already joined this room's party. Claim it instead, from inside the room."
              )
            );
          }
          const replaced = await takeOverEmptySystemRoomParty(
            existing.id,
            input.id,
            obrRoomId
          );
          if (replaced) {
            return ok({ id: input.id, obrRoomId });
          }
        }

        return fail(
          apiError(
            409,
            'ROOM_ALREADY_PROMOTED',
            'This Owlbear room is already linked to another party'
          )
        );
      } catch (err) {
        return fail(
          unexpected(
            log,
            err,
            'PARTY_ATTACH_FAILED',
            'Failed to attach Owlbear room'
          )
        );
      }
    },

    async detachRoom(input: {
      session: AppSession;
      id: string;
    }): Promise<ServiceResult<{ id: string; obrRoomId: null }>> {
      const denied = await ensureOwner(input.session, input.id);
      if (denied) {
        return fail(denied);
      }
      try {
        await partyRepository.setPartyObrRoom(input.id, null);
        return ok({ id: input.id, obrRoomId: null });
      } catch (err) {
        return fail(
          unexpected(
            log,
            err,
            'PARTY_DETACH_FAILED',
            'Failed to detach Owlbear room'
          )
        );
      }
    },

    async listParties(input: {
      session: AppSession;
    }): Promise<ServiceResult<Record<string, unknown>[]>> {
      if (!isGm(input.session)) {
        return fail(unauthorized());
      }
      const ownerUserId = sessionUserId(input.session) as string;

      try {
        const parties = await partyRepository.listPartiesByOwner(ownerUserId);
        return ok(
          parties.map((party) => ({
            id: party.id,
            name: party.name,
            inviteToken: party.inviteToken,
            invitePath: invitePathFor(party.inviteToken),
            memberCount: party.memberCount,
            maxMembers: PARTY_MAX_MEMBERS,
            createdAt: party.createdAt,
            updatedAt: party.updatedAt,
          }))
        );
      } catch (err) {
        return fail(
          unexpected(log, err, 'PARTY_LIST_FAILED', 'Failed to list parties')
        );
      }
    },

    /**
     * Who may open a party's stream, and whose presence that connection holds.
     * Access matches `getParty` exactly — same 400, same 404 for both a missing
     * party and one the caller cannot see — but this reads no HP, class or
     * timestamp and resolves no class versions, so a reconnect costs one query.
     */
    async openStream(input: {
      session: AppSession;
      id: string;
    }): Promise<ServiceResult<PartyStreamPayload>> {
      if (!isValidUUID(input.id)) {
        return fail(badRequest('INVALID_PARTY_ID', 'Invalid party ID'));
      }

      try {
        const party = await partyRepository.getPartyStreamRow(input.id);
        if (!party) {
          return fail(notFound('PARTY_NOT_FOUND', 'Party not found'));
        }

        const characterIds = party.members.map((member) => member.id);
        const userId = sessionUserId(input.session);
        if (userId && party.ownerUserId === userId) {
          // A GM observes the party; presence belongs to the players in it.
          return ok({ characterIds, presenceCharacterId: null });
        }

        const ownedMember = party.members.find((member) =>
          ownsCharacter(input.session, member)
        );
        if (!ownedMember) {
          return fail(notFound('PARTY_NOT_FOUND', 'Party not found'));
        }
        return ok({ characterIds, presenceCharacterId: ownedMember.id });
      } catch (err) {
        return fail(
          unexpected(log, err, 'PARTY_FETCH_FAILED', 'Failed to fetch party')
        );
      }
    },

    async getParty(input: {
      session: AppSession;
      id: string;
    }): Promise<ServiceResult<PartyDetailPayload>> {
      if (!isValidUUID(input.id)) {
        return fail(badRequest('INVALID_PARTY_ID', 'Invalid party ID'));
      }

      try {
        const party = await partyRepository.getPartyById(input.id);
        // Never leak existence: a missing party and a party the caller can't
        // see both return the same 404.
        if (!party) {
          return fail(notFound('PARTY_NOT_FOUND', 'Party not found'));
        }

        const userId = sessionUserId(input.session);
        if (userId && party.ownerUserId === userId) {
          return ok(await manageView(party, input.session));
        }

        const isMember = party.members.some((member) =>
          ownsCharacter(input.session, member)
        );
        if (isMember) {
          return ok(await readView(party, input.session));
        }

        return fail(notFound('PARTY_NOT_FOUND', 'Party not found'));
      } catch (err) {
        return fail(
          unexpected(log, err, 'PARTY_FETCH_FAILED', 'Failed to fetch party')
        );
      }
    },

    async getInvite(input: {
      token: string;
    }): Promise<ServiceResult<PartyInviteSummaryPayload>> {
      if (typeof input.token !== 'string' || input.token.length === 0) {
        return fail(
          apiError(
            410,
            'PARTY_INVITE_INVALID',
            'This invite link is no longer valid'
          )
        );
      }

      try {
        const party = await partyRepository.getPartyByInviteToken(input.token);
        if (!party) {
          return fail(
            apiError(
              410,
              'PARTY_INVITE_INVALID',
              'This invite link is no longer valid'
            )
          );
        }

        return ok({
          id: party.id,
          name: party.name,
          maxMembers: PARTY_MAX_MEMBERS,
        });
      } catch (err) {
        return fail(
          unexpected(
            log,
            err,
            'PARTY_INVITE_FETCH_FAILED',
            'Failed to fetch party invite'
          )
        );
      }
    },

    async renameParty(input: {
      session: AppSession;
      id: string;
      name: string;
    }): Promise<ServiceResult<Record<string, unknown>>> {
      const denied = await ensureOwner(input.session, input.id);
      if (denied) {
        return fail(denied);
      }

      const name = typeof input.name === 'string' ? input.name.trim() : '';
      if (name.length === 0) {
        return fail(badRequest('INVALID_PARTY_NAME', 'Party name is required'));
      }

      try {
        await partyRepository.renameParty(input.id, name);
        return ok({ id: input.id, name });
      } catch (err) {
        return fail(
          unexpected(log, err, 'PARTY_RENAME_FAILED', 'Failed to rename party')
        );
      }
    },

    async setMiseries(input: {
      session: AppSession;
      id: string;
      miseryCount: number;
    }): Promise<
      ServiceResult<{ miseryCount: number; updatedCharacters: number }>
    > {
      const denied = await ensureOwner(input.session, input.id);
      if (denied) {
        return fail(denied);
      }
      if (
        !Number.isInteger(input.miseryCount) ||
        input.miseryCount < 0 ||
        input.miseryCount > 7
      ) {
        return fail(
          badRequest(
            'INVALID_MISERY_COUNT',
            'Misery count must be between 0 and 7'
          )
        );
      }

      try {
        const characterIds = await partyRepository.setPartyMiseryCount(
          input.id,
          input.miseryCount
        );
        await publishCharacterUpdates(partyBus, characterIds, ['miseryCount'], log);
        return ok({
          miseryCount: input.miseryCount,
          updatedCharacters: characterIds.length,
        });
      } catch (err) {
        return fail(
          unexpected(
            log,
            err,
            'PARTY_MISERIES_UPDATE_FAILED',
            'Failed to update party Miseries'
          )
        );
      }
    },

    async regenerateLink(input: {
      session: AppSession;
      id: string;
    }): Promise<ServiceResult<Record<string, unknown>>> {
      const denied = await ensureOwner(input.session, input.id);
      if (denied) {
        return fail(denied);
      }

      try {
        const token = newInviteToken();
        await partyRepository.rotateInviteToken(input.id, token);
        partyBus?.publish(input.id, { type: 'party.linkRotated' });
        return ok({
          id: input.id,
          inviteToken: token,
          invitePath: invitePathFor(token),
        });
      } catch (err) {
        return fail(
          unexpected(
            log,
            err,
            'PARTY_REGENERATE_FAILED',
            'Failed to regenerate invite link'
          )
        );
      }
    },

    async disbandParty(input: {
      session: AppSession;
      id: string;
    }): Promise<ServiceResult<void>> {
      const denied = await ensureOwner(input.session, input.id);
      if (denied) {
        return fail(denied);
      }

      try {
        await partyRepository.deleteParty(input.id);
        partyBus?.publish(input.id, { type: 'party.closed' });
        return ok(undefined);
      } catch (err) {
        return fail(
          unexpected(
            log,
            err,
            'PARTY_DISBAND_FAILED',
            'Failed to disband party'
          )
        );
      }
    },

    async joinParty(input: {
      session: AppSession;
      token: string;
      characterId: string;
    }): Promise<ServiceResult<Record<string, unknown>>> {
      if (!isValidUUID(input.characterId)) {
        return fail(badRequest('INVALID_CHARACTER_ID', 'Invalid character ID'));
      }
      if (typeof input.token !== 'string' || input.token.length === 0) {
        // An empty/absent token can never resolve a party — treat as gone.
        return fail(
          apiError(
            410,
            'PARTY_INVITE_INVALID',
            'This invite link is no longer valid'
          )
        );
      }

      try {
        const party = await partyRepository.getPartyByInviteToken(input.token);
        // Invalid or rotated token → 410 Gone.
        if (!party) {
          return fail(
            apiError(
              410,
              'PARTY_INVITE_INVALID',
              'This invite link is no longer valid'
            )
          );
        }

        const character = await characterRepository.getMembership(
          input.characterId
        );
        if (!character) {
          return fail(notFound('CHARACTER_NOT_FOUND', 'Character not found'));
        }
        // Must own the character being bound.
        if (!ownsCharacter(input.session, character)) {
          return fail(characterAccessDenied());
        }
        const userId = sessionUserId(input.session);
        const ownParty = ownerCannotJoin(party, userId);
        if (ownParty) {
          return fail(ownParty);
        }
        // Already in THIS party → idempotent success.
        if (character.partyId === party.id) {
          return ok({
            partyId: party.id,
            redirect: `/party/${party.id}/character/${character.id}`,
          });
        }
        // In ANOTHER party → conflict (FE offers leave + rejoin).
        if (character.partyId) {
          return fail(
            apiError(
              409,
              'CHARACTER_IN_ANOTHER_PARTY',
              'This scvm already belongs to another party'
            )
          );
        }

        const seated = await membership.takeSeat({
          partyId: party.id,
          userId,
          characterId: character.id,
        });
        if (!seated.ok) {
          return fail(seated.error);
        }

        return ok({
          partyId: party.id,
          redirect: `/party/${party.id}/character/${character.id}`,
        });
      } catch (err) {
        return fail(
          unexpected(log, err, 'PARTY_JOIN_FAILED', 'Failed to join party')
        );
      }
    },

    async replaceMember(input: {
      session: AppSession;
      id: string;
      oldCharacterId: string;
      newCharacterId: string;
    }): Promise<ServiceResult<Record<string, unknown>>> {
      if (!isValidUUID(input.id)) {
        return fail(badRequest('INVALID_PARTY_ID', 'Invalid party ID'));
      }
      if (
        !isValidUUID(input.oldCharacterId) ||
        !isValidUUID(input.newCharacterId)
      ) {
        return fail(badRequest('INVALID_CHARACTER_ID', 'Invalid character ID'));
      }
      if (input.oldCharacterId === input.newCharacterId) {
        return fail(
          badRequest(
            'INVALID_REPLACEMENT_CHARACTER',
            'Replacement character must be different'
          )
        );
      }

      try {
        const [oldCharacter, newCharacter] = await Promise.all([
          characterRepository.getMembership(input.oldCharacterId),
          characterRepository.getMembership(input.newCharacterId),
        ]);

        if (!oldCharacter || !newCharacter) {
          return fail(notFound('CHARACTER_NOT_FOUND', 'Character not found'));
        }
        if (
          !ownsCharacter(input.session, oldCharacter) ||
          !ownsCharacter(input.session, newCharacter)
        ) {
          return fail(characterAccessDenied());
        }
        if (oldCharacter.partyId !== input.id) {
          return fail(
            notFound('PARTY_MEMBERSHIP_NOT_FOUND', 'Membership not found')
          );
        }
        if (newCharacter.partyId && newCharacter.partyId !== input.id) {
          return fail(
            apiError(
              409,
              'CHARACTER_IN_ANOTHER_PARTY',
              'This scvm already belongs to another party'
            )
          );
        }

        if (newCharacter.partyId !== input.id) {
          const seated = await membership.takeSeat({
            partyId: input.id,
            userId: sessionUserId(input.session),
            characterId: newCharacter.id,
            replacing: oldCharacter.id,
          });
          if (!seated.ok) {
            return fail(seated.error);
          }
        }

        return ok({
          partyId: input.id,
          redirect: `/party/${input.id}/character/${newCharacter.id}`,
        });
      } catch (err) {
        return fail(
          unexpected(
            log,
            err,
            'PARTY_REPLACEMENT_FAILED',
            'Failed to bind replacement to party'
          )
        );
      }
    },

    async leaveParty(input: {
      session: AppSession;
      id: string;
      characterId: string;
    }): Promise<ServiceResult<void>> {
      if (!isValidUUID(input.id)) {
        return fail(badRequest('INVALID_PARTY_ID', 'Invalid party ID'));
      }
      if (!isValidUUID(input.characterId)) {
        return fail(badRequest('INVALID_CHARACTER_ID', 'Invalid character ID'));
      }

      try {
        const character = await characterRepository.getMembership(
          input.characterId
        );
        if (!character) {
          return fail(notFound('CHARACTER_NOT_FOUND', 'Character not found'));
        }
        if (!ownsCharacter(input.session, character)) {
          return fail(characterAccessDenied());
        }
        // The character must actually be in this party to leave it.
        if (character.partyId !== input.id) {
          return fail(
            notFound('PARTY_MEMBERSHIP_NOT_FOUND', 'Membership not found')
          );
        }

        return await removePartyMember(input, 'left');
      } catch (err) {
        return fail(
          unexpected(log, err, 'PARTY_LEAVE_FAILED', 'Failed to leave party')
        );
      }
    },

    async kick(input: {
      session: AppSession;
      id: string;
      characterId: string;
    }): Promise<ServiceResult<void>> {
      if (!isValidUUID(input.characterId)) {
        return fail(badRequest('INVALID_CHARACTER_ID', 'Invalid character ID'));
      }

      const denied = await ensureOwner(input.session, input.id);
      if (denied) {
        return fail(denied);
      }

      try {
        const character = await characterRepository.getMembership(
          input.characterId
        );
        // The member must be in this party to be kicked.
        if (!character || character.partyId !== input.id) {
          return fail(
            notFound('PARTY_MEMBERSHIP_NOT_FOUND', 'Membership not found')
          );
        }

        return await removePartyMember(input, 'kicked');
      } catch (err) {
        return fail(
          unexpected(log, err, 'PARTY_KICK_FAILED', 'Failed to remove member')
        );
      }
    },
  };
}
