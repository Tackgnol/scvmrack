import type { Prisma } from '@prisma/client';
import { Roller, OSRandomEngine } from '@tackgnol/rpg-tools-roller';
import {
  characterRepository,
  type CharacterPartyAccessRow,
  type CharacterSummaryRow,
} from '../repositories/character-repository.js';
import { characterCreateDataFromDraft, randomCharacterCreateData } from './character-generation.js';
import { createPartyMembership, ownerCannotJoin } from './party-membership.js';
import { classChoiceError, pickPoolClass } from './character-class-choice.js';
import {
  classPoolScopeFromQuery,
  resolvePartyClassPool,
  type PartyClassPool,
} from './party-class-pool-service.js';
import { getCharacterFull } from '../lib/get-character-full.js';
import type { CharacterSheet } from '../schemas/character.js';
import { hydrateInventoryUses } from './inventory-uses.js';
import { hasObrPlayerCharacterAccess } from './obr-character-access-service.js';
import type { ObrCharacterAccessContext } from '../types/obr-character-access.js';
import type { CharacterDraft } from '../lib/draft-seeds.js';
import { normalizeDropLowestAbilities } from '../lib/draft-seeds.js';
import {
  isValidLocale,
  isValidUUID,
  sanitizeCharacterUpdate,
} from '../utils.js';
import {
  ApiHttpError,
  apiError,
  badRequest,
  characterAccessDenied,
  conflict,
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
import { publishCharacterUpdates } from './character-events.js';
import {
  ownsCharacter,
  sessionId,
  sessionUserId,
  type AppSession,
} from './session.js';

export type { AppSession } from './session.js';

export type CharacterListRow = {
  id: string;
  name: string;
  classId: number | null;
  className: string | null;
  currentHp: number;
  maxHp: number;
  partyId: string | null;
  joinedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function sessionIsAnonymous(session: AppSession): boolean {
  return session?.user?.isAnonymous === true;
}

function resolveListLocale(rawLocale: unknown, acceptLanguage: unknown): 'en' | 'pl' {
  if (isValidLocale(rawLocale)) {
    return rawLocale;
  }

  if (typeof acceptLanguage !== 'string' || acceptLanguage.length === 0) {
    return 'en';
  }

  const primaryTag = acceptLanguage.split(',')[0]?.trim().toLowerCase();
  if (!primaryTag) {
    return 'en';
  }

  if (primaryTag === 'pl' || primaryTag.startsWith('pl-')) {
    return 'pl';
  }

  return 'en';
}

type ObrPlayerBinding = { roomId: string; playerId: string };
type PartyTarget = { id: string; ownerUserId: string };

/** Where a forged scvm lands, resolved up front so guards and persistence stay explicit. */
export type ForgeDestination =
  | { kind: 'solo'; pool: PartyClassPool }
  | { kind: 'obrRoom'; pool: PartyClassPool; obrBinding: ObrPlayerBinding }
  | { kind: 'unboundParty'; pool: PartyClassPool; party: PartyTarget }
  | {
      kind: 'obrPartyRoom';
      pool: PartyClassPool;
      party: PartyTarget;
      obrBinding: ObrPlayerBinding;
    };

async function resolveForgeDestination(input: {
  inviteToken?: string | null;
  obrRoomId?: string | null;
  obrPlayerId?: string | null;
}): Promise<ServiceResult<ForgeDestination>> {
  const scope = classPoolScopeFromQuery(input.inviteToken, input.obrRoomId);
  const poolResult = await resolvePartyClassPool(scope);
  if (!poolResult.ok) {
    return poolResult;
  }
  const pool = poolResult.value;
  const obrBinding =
    scope.kind === 'obrRoom' && input.obrPlayerId
      ? { roomId: scope.obrRoomId, playerId: input.obrPlayerId }
      : undefined;

  if (pool.party && obrBinding) {
    return ok({ kind: 'obrPartyRoom', pool, party: pool.party, obrBinding });
  }
  if (pool.party) {
    return ok({ kind: 'unboundParty', pool, party: pool.party });
  }
  if (obrBinding) {
    return ok({ kind: 'obrRoom', pool, obrBinding });
  }
  return ok({ kind: 'solo', pool });
}

function validateDestinationAccess(
  destination: ForgeDestination,
  userId: string,
  hasDraft: boolean
): ApiHttpError | null {
  if (destination.kind === 'unboundParty' && !hasDraft) {
    return badRequest('DRAFT_REQUIRED', 'Forge a scvm to join a party');
  }
  if (destination.kind === 'unboundParty' || destination.kind === 'obrPartyRoom') {
    return ownerCannotJoin(destination.party, userId);
  }
  return null;
}

async function buildCharacterCreateData(input: {
  pool: PartyClassPool;
  userId: string;
  draft?: CharacterDraft | null;
  classId?: number | null;
  classless?: boolean;
}): Promise<ServiceResult<Prisma.CharacterUncheckedCreateInput>> {
  if (input.draft) {
    if (
      input.draft.classless &&
      normalizeDropLowestAbilities(input.draft.dropLowestAbilities).length !== 2
    ) {
      return fail(
        badRequest(
          'CLASSLESS_STATS_INCOMPLETE',
          'Choose two abilities to use the 4d6 drop-lowest result'
        )
      );
    }
    // A draft without a class rolls classless, so it needs Classless allowed.
    const classless = input.draft.classless || input.draft.classId === null;
    const unavailable = classChoiceError(
      input.pool,
      classless,
      classless ? null : input.draft.classId
    );
    if (unavailable) {
      return fail(unavailable);
    }
    return ok(await characterCreateDataFromDraft(input.draft, input.userId));
  }

  const roller = new Roller({ engine: new OSRandomEngine() });
  let classId = input.classless ? null : input.classId ?? null;
  if (classId === null && !input.classless) {
    const picked = await pickPoolClass(input.pool, roller);
    if (!picked.ok) {
      return picked;
    }
    classId = picked.value;
  }
  const unavailable = classChoiceError(input.pool, input.classless === true, classId);
  if (unavailable) {
    return fail(unavailable);
  }
  return ok(await randomCharacterCreateData(classId, roller, input.userId));
}

/**
 * Inserts a scvm outside any party: bound to an Owlbear player's seat, or on its own. A guest
 * replacing their scvm in a room loses the old one in the same transaction.
 */
function insertCharacter(
  data: Prisma.CharacterUncheckedCreateInput,
  target: {
    obrBinding?: ObrPlayerBinding;
    replaceUserId?: string;
  }
): Promise<string> {
  const { obrBinding, replaceUserId } = target;
  return characterRepository.transaction(
    async (ops) => {
      if (replaceUserId) {
        await ops.deleteCharactersOf(replaceUserId);
      }
      const characterId = await ops.createCharacter(data);
      if (obrBinding) {
        await ops.bindObrPlayer(obrBinding, characterId);
      }
      return characterId;
    },
    obrBinding ? { roomId: obrBinding.roomId } : undefined
  );
}

/**
 * Character business logic. Returns a stable {@link ServiceResult}: known
 * failures (auth, ownership, validation, not-found) are returned as
 * `ApiHttpError` values. Unexpected failures are mapped to a 5xx `ApiHttpError`
 * after logging the raw error, so the controller can hand them to the central
 * error handler (which reports 5xx to Sentry).
 */
export function createCharacterService(
  log: ServiceLogger,
  partyBus?: PartyEventBus
) {
  const membership = createPartyMembership(partyBus);

  async function resolveReadAccess(
    id: string,
    session: AppSession,
    obrAccess?: ObrCharacterAccessContext | null
  ): Promise<
    | { ok: true; viewerAccess: 'owner' | 'party'; row: CharacterPartyAccessRow }
    | { ok: false; error: ApiHttpError }
  > {
    if (!sessionUserId(session) && !sessionId(session)) {
      return { ok: false, error: unauthorized() };
    }

    const row = await characterRepository.getPartyAccessContext(id);
    if (!row) {
      return {
        ok: false,
        error: notFound('CHARACTER_NOT_FOUND', 'Character not found'),
      };
    }

    if (ownsCharacter(session, row)) {
      return { ok: true, viewerAccess: 'owner', row };
    }

    if (await hasObrPlayerCharacterAccess(id, obrAccess)) {
      return { ok: true, viewerAccess: 'owner', row };
    }

    const userId = sessionUserId(session);
    if (row.partyId && row.party) {
      if (userId && row.party.ownerUserId === userId) {
        return { ok: true, viewerAccess: 'party', row };
      }

      const isPartyMember = row.party.members.some((member) =>
        ownsCharacter(session, member)
      );
      if (isPartyMember) {
        return { ok: true, viewerAccess: 'party', row };
      }
    }

    return { ok: false, error: characterAccessDenied() };
  }

  async function ensureOwnership(
    id: string,
    session: AppSession,
    obrAccess?: ObrCharacterAccessContext | null
  ): Promise<ApiHttpError | null> {
    const userId = sessionUserId(session);
    if (!userId && !sessionId(session)) {
      return unauthorized();
    }

    const row = await characterRepository.getPartyAccessContext(id);
    if (!row) {
      return notFound('CHARACTER_NOT_FOUND', 'Character not found');
    }

    if (ownsCharacter(session, row)) {
      return null;
    }

    if (await hasObrPlayerCharacterAccess(id, obrAccess)) {
      return null;
    }

    return characterAccessDenied();
  }

  async function persistForgedCharacter(
    destination: ForgeDestination,
    data: Prisma.CharacterUncheckedCreateInput,
    userId: string,
    replacingGuest: boolean
  ): Promise<ServiceResult<string>> {
    const replaceUserId = replacingGuest ? userId : undefined;
    switch (destination.kind) {
      case 'solo':
        return ok(await insertCharacter(data, {}));
      case 'obrRoom':
        return ok(
          await insertCharacter(data, {
            obrBinding: destination.obrBinding,
            replaceUserId,
          })
        );
      case 'unboundParty':
        return membership.takeSeat({
          partyId: destination.party.id,
          userId,
          create: data,
          obrBinding: undefined,
          replacingGuest: replaceUserId,
        });
      case 'obrPartyRoom':
        return membership.takeSeat({
          partyId: destination.party.id,
          userId,
          create: data,
          obrBinding: destination.obrBinding,
          replacingGuest: replaceUserId,
        });
    }
  }

  return {
    async generate(input: {
      session: AppSession;
      /** A party invite: the scvm is forged from its pool and joins it in the same transaction. */
      inviteToken?: string | null;
      obrRoomId?: string | null;
      obrPlayerId?: string | null;
      classId?: number | null;
      classless?: boolean;
      draft?: CharacterDraft | null;
      replace?: boolean;
      locale: string;
    }): Promise<ServiceResult<CharacterSheet>> {
      const userId = sessionUserId(input.session);
      if (!userId) {
        return fail(unauthorized());
      }

      try {
        const destinationResult = await resolveForgeDestination({
          inviteToken: input.inviteToken,
          obrRoomId: input.obrRoomId,
          obrPlayerId: input.obrPlayerId,
        });
        if (!destinationResult.ok) {
          return fail(destinationResult.error);
        }
        const destination = destinationResult.value;
        const accessError = validateDestinationAccess(destination, userId, Boolean(input.draft));
        if (accessError) {
          return fail(accessError);
        }

        // One scvm per guest. An anonymous session may hold only a single
        // character, so creating another is a 409 unless the caller opts into
        // replacing — a plain create can never silently destroy an existing
        // scvm. Authenticated accounts keep their full roster. The conflict is
        // checked before any write so we never create-then-409.
        const isGuest = sessionIsAnonymous(input.session);
        if (isGuest && !input.replace) {
          if (await characterRepository.userHasCharacters(userId)) {
            return fail(
              conflict(
                'SCVM_ALREADY_EXISTS',
                'You already have a scvm. Replace it to forge a new one.'
              )
            );
          }
        }

        const createData = await buildCharacterCreateData({
          pool: destination.pool,
          userId,
          draft: input.draft,
          classId: input.classId,
          classless: input.classless,
        });
        if (!createData.ok) {
          return createData;
        }

        const replacingGuest = isGuest && Boolean(input.replace);
        const created = await persistForgedCharacter(
          destination,
          createData.value,
          userId,
          replacingGuest
        );
        if (!created.ok) {
          return fail(created.error);
        }
        const characterId = created.value;

        const character = await getCharacterFull(characterId, input.locale);
        if (!character) {
          return fail(
            apiError(
              500,
              'CHARACTER_GENERATION_FETCH_FAILED',
              'Failed to fetch generated character'
            )
          );
        }

        // Opt-in solo replace: now that the new scvm exists and is owned, prune
        // the guest's prior one(s). Generate-first-then-prune mirrors the in-sheet
        // kill-and-replace and leaves no zero-scvm window — so a prune failure is
        // logged and non-blocking rather than failing an otherwise-good create.
        if (destination.kind === 'solo' && replacingGuest) {
          try {
            await characterRepository.deleteOthersForUser(userId, characterId);
          } catch (err) {
            log.error(err, 'Failed to prune prior guest characters after replace');
          }
        }

        return ok(character);
      } catch (err) {
        return fail(
          unexpected(log, err,'CHARACTER_GENERATION_FAILED', 'Failed to generate character')
        );
      }
    },

    async count(): Promise<ServiceResult<{ total: number }>> {
      try {
        return ok({ total: await characterRepository.count() });
      } catch (err) {
        return fail(
          unexpected(log, err,'CHARACTER_COUNT_FAILED', 'Failed to count characters')
        );
      }
    },

    async getById(input: {
      id: string;
      session: AppSession;
      locale: string;
      obrAccess?: ObrCharacterAccessContext | null;
    }): Promise<ServiceResult<CharacterSheet>> {
      if (!isValidUUID(input.id)) {
        return fail(badRequest('INVALID_CHARACTER_ID', 'Invalid character ID'));
      }

      let access: Awaited<ReturnType<typeof resolveReadAccess>>;
      try {
        access = await resolveReadAccess(
          input.id,
          input.session,
          input.obrAccess
        );
      } catch (err) {
        return fail(
          unexpected(log, err,'CHARACTER_ACCESS_CHECK_FAILED', 'Failed to check character access')
        );
      }
      if (!access.ok) {
        return fail(access.error);
      }

      try {
        const character = await getCharacterFull(input.id, input.locale);
        if (!character) {
          return fail(notFound('CHARACTER_NOT_FOUND', 'Character not found'));
        }
        return ok({
          ...character,
          viewerAccess: access.viewerAccess,
        });
      } catch (err) {
        return fail(
          unexpected(log, err,'CHARACTER_FETCH_FAILED', 'Failed to fetch character')
        );
      }
    },

    async update(input: {
      id: string;
      session: AppSession;
      body: Record<string, unknown>;
      rawLocale: unknown;
      obrAccess?: ObrCharacterAccessContext | null;
    }): Promise<ServiceResult<CharacterSheet>> {
      if (!isValidUUID(input.id)) {
        return fail(badRequest('INVALID_CHARACTER_ID', 'Invalid character ID'));
      }

      const denied = await ensureOwnership(
        input.id,
        input.session,
        input.obrAccess
      );
      if (denied) {
        return fail(denied);
      }

      const locale = isValidLocale(input.rawLocale) ? input.rawLocale : 'en';
      const updates = sanitizeCharacterUpdate(input.body);
      const changedFields = Object.keys(updates);

      if (changedFields.length === 0) {
        return fail(
          badRequest('EMPTY_CHARACTER_UPDATE', 'No valid fields to update')
        );
      }

      try {
        // Hydrate inventory uses for equipment and storage if present.
        if (Array.isArray(updates['equipment']) || Array.isArray(updates['storage'])) {
          const roller = new Roller({ engine: new OSRandomEngine() });

          // Use the patch's presence if present, otherwise fetch the stored one.
          let presence: number;
          if (typeof updates['presence'] === 'number') {
            presence = updates['presence'];
          } else {
            const char = await characterRepository.getPresence(input.id);
            presence = char?.presence ?? 10;
          }

          if (Array.isArray(updates['equipment'])) {
            updates['equipment'] = await hydrateInventoryUses(
              updates['equipment'] as unknown[],
              presence,
              true,
              roller
            );
          }
          if (Array.isArray(updates['storage'])) {
            updates['storage'] = await hydrateInventoryUses(
              updates['storage'] as unknown[],
              presence,
              false,
              roller
            );
          }
        }

        const outcome = await characterRepository.update(input.id, updates as Prisma.CharacterUpdateInput, {
          expectedUpdatedAt:
            typeof input.body.expectedUpdatedAt === 'string'
              ? new Date(input.body.expectedUpdatedAt)
              : undefined,
          saveId: typeof input.body.saveId === 'string' ? input.body.saveId : undefined,
        });
        if (outcome === 'missing') {
          return fail(notFound('CHARACTER_NOT_FOUND', 'Character not found'));
        }
        if (outcome === 'stale') {
          return fail(conflict('CHARACTER_CHANGED', 'Character changed in another tab. Reload before editing again.'));
        }

        const character = await getCharacterFull(input.id, locale);
        if (!character) {
          return fail(notFound('CHARACTER_NOT_FOUND', 'Character not found'));
        }
        // A replayed save is a retry of one that already landed (its response was lost) and was announced then.
        if (outcome === 'saved') {
          await publishCharacterUpdates(partyBus, [input.id], changedFields, log);
        }
        return ok(character);
      } catch (err) {
        return fail(
          unexpected(log, err,'CHARACTER_UPDATE_FAILED', 'Failed to update character')
        );
      }
    },

    async list(input: {
      session: AppSession;
      rawLocale?: unknown;
      acceptLanguage: unknown;
    }): Promise<ServiceResult<CharacterListRow[]>> {
      const userId = sessionUserId(input.session);
      if (!userId) {
        return fail(unauthorized());
      }

      const locale = resolveListLocale(input.rawLocale, input.acceptLanguage);

      try {
        const characters = await characterRepository.listSummariesByUser(userId);

        const classIds = [
          ...new Set(
            characters
              .map((c) => c.classId)
              .filter((id): id is number => id !== null)
          ),
        ];
        const classNameMap = await characterRepository.getClassNameMap(
          classIds,
          locale
        );

        const rows: CharacterListRow[] = characters.map(
          (c: CharacterSummaryRow) => ({
            id: c.id,
            name: c.name,
            classId: c.classId,
            className:
              c.classId !== null ? (classNameMap.get(c.classId) ?? null) : null,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
            partyId: c.partyId,
            joinedAt: c.joinedAt,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
          })
        );
        return ok(rows);
      } catch (err) {
        return fail(
          unexpected(log, err,'CHARACTER_LIST_FAILED', 'Failed to list characters')
        );
      }
    },

    async remove(input: {
      id: string;
      session: AppSession;
    }): Promise<ServiceResult<void>> {
      if (!isValidUUID(input.id)) {
        return fail(badRequest('INVALID_CHARACTER_ID', 'Invalid character ID'));
      }

      const denied = await ensureOwnership(input.id, input.session);
      if (denied) {
        return fail(denied);
      }

      try {
        const partyBinding = await characterRepository.getPartyId(input.id);
        const deleted = partyBinding?.partyId
          ? await membership.giveUpSeat({
              partyId: partyBinding.partyId,
              characterId: input.id,
              reason: 'deleted',
            })
          : (await characterRepository.deleteById(input.id)).count > 0;
        if (!deleted) {
          return fail(notFound('CHARACTER_NOT_FOUND', 'Character not found'));
        }
        return ok(undefined);
      } catch (err) {
        if (
          err instanceof Error &&
          err.message.includes('Character not found')
        ) {
          return fail(notFound('CHARACTER_NOT_FOUND', 'Character not found'));
        }
        return fail(
          unexpected(log, err,'CHARACTER_DELETE_FAILED', 'Failed to delete character')
        );
      }
    },
  };
}
