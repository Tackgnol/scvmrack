import prisma from '../lib/prisma.js';
import { Prisma } from '@prisma/client';

/** What `create` takes: a character row as the database stores it, foreign keys included. */
export type CharacterCreateData = Prisma.CharacterUncheckedCreateInput;
/** What `update` takes: the columns a write changes. */
export type CharacterUpdateData = Prisma.CharacterUpdateInput;
import type { CharacterData } from '../lib/generate-character.js';
import { advisoryLock } from './advisory-lock.js';
import {
  CHARACTER_MEMBERSHIP_SELECT,
  characterTxOps,
  characterVersionGuard,
  type CharacterMembershipRow,
  type CharacterTxOps,
} from './character-tx.js';

/**
 * Character data-access layer. The ONLY place that talks to Prisma for character
 * (and character-list localization) reads/writes. Holds no business logic.
 */

export type CharacterSummaryRow = {
  id: string;
  name: string;
  classId: number | null;
  currentHp: number;
  maxHp: number;
  partyId: string | null;
  joinedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CharacterPartyAccessRow = {
  userId: string | null;
  sessionId: string | null;
  partyId: string | null;
  party: {
    ownerUserId: string;
    members: Array<{
      userId: string | null;
      sessionId: string | null;
    }>;
  } | null;
};

export type CharacterUpdateAudience = { characterId: string; partyIds: string[] };

/**
 * What a character update did: `saved` wrote it; `missing` found no character with the id; `stale`
 * wrote nothing because the character changed since `expectedUpdatedAt`; `replayed` wrote nothing
 * because a save with this `saveId` already landed.
 */
export type CharacterSaveOutcome = 'saved' | 'missing' | 'stale' | 'replayed';

function hasPrismaCode(err: unknown, code: string): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === code;
}

/** The insertable row for a rolled scvm, owned by `userId` when given; a classless roll's stat options are not stored. */
export function characterCreateInput(
  data: CharacterData,
  userId?: string
): Prisma.CharacterUncheckedCreateInput {
  const { classlessStatOptions: _classlessStatOptions, ...persistedData } = data;
  return {
    ...(userId ? { userId } : {}),
    ...persistedData,
    abilities: persistedData.abilities as object[],
    equipment: persistedData.equipment as object[],
    equippedWeapons: persistedData.equippedWeapons as object[],
    equippedArmor: (persistedData.equippedArmor as object | null) ?? Prisma.DbNull,
  };
}


export const characterRepository = {
  /** Parties that can observe this scvm through membership or a live room binding. */
  async getUpdateAudiences(characterIds: readonly string[]): Promise<CharacterUpdateAudience[]> {
    const ids = [...new Set(characterIds)];
    if (ids.length === 0) {
      return [];
    }
    const [characters, players, tokens] = await Promise.all([
      prisma.character.findMany({ where: { id: { in: ids } }, select: { id: true, partyId: true } }),
      prisma.obrPlayerCharacterBinding.findMany({ where: { characterId: { in: ids } }, select: { characterId: true, obrRoomId: true } }),
      prisma.obrTokenCharacterBinding.findMany({ where: { characterId: { in: ids } }, select: { characterId: true, obrRoomId: true } }),
    ]);
    const bindings = [...players, ...tokens];
    const roomIds = [...new Set(bindings.map(binding => binding.obrRoomId))];
    // The app attaches rooms through parties.obr_room_id; the SDK registry's party_id is optional.
    const parties = roomIds.length === 0 ? [] : await prisma.party.findMany({
      where: { obrRoomId: { in: roomIds } }, select: { id: true, obrRoomId: true },
    });
    const roomParties = new Map(parties.map(party => [party.obrRoomId, party.id]));
    const audiences = new Map(ids.map(id => [id, new Set<string>()] as const));
    for (const character of characters) {
      if (character.partyId) {
        audiences.get(character.id)?.add(character.partyId);
      }
    }
    for (const binding of bindings) {
      const partyId = roomParties.get(binding.obrRoomId);
      if (partyId) {
        audiences.get(binding.characterId)?.add(partyId);
      }
    }
    return [...audiences].map(([characterId, partyIds]) => ({ characterId, partyIds: [...partyIds] }));
  },

  /** Inserts one character outside any transaction and returns its id. */
  async create(data: Prisma.CharacterUncheckedCreateInput): Promise<string> {
    const character = await prisma.character.create({
      data,
      select: { id: true },
    });
    return character.id;
  },

  /** Owner lookup for ownership checks. `null` when the row does not exist. */
  getOwnerId(id: string): Promise<{ userId: string | null } | null> {
    return prisma.character.findUnique({
      where: { id },
      select: { userId: true },
    });
  },

  getPresence(id: string): Promise<{ presence: number } | null> {
    return prisma.character.findUnique({
      where: { id },
      select: { presence: true },
    });
  },

  getMembership(id: string): Promise<CharacterMembershipRow | null> {
    return prisma.character.findUnique({
      where: { id },
      select: CHARACTER_MEMBERSHIP_SELECT,
    });
  },

  getPartyId(id: string): Promise<{ partyId: string | null } | null> {
    return prisma.character.findUnique({
      where: { id },
      select: { partyId: true },
    });
  },

  transferOwnership(id: string, userId: string): Promise<unknown> {
    return prisma.character.update({
      where: { id },
      data: { userId, sessionId: null },
    });
  },

  getPartyAccessContext(id: string): Promise<CharacterPartyAccessRow | null> {
    return prisma.character.findUnique({
      where: { id },
      select: {
        userId: true,
        sessionId: true,
        partyId: true,
        party: {
          select: {
            ownerUserId: true,
            members: {
              select: {
                userId: true,
                sessionId: true,
              },
            },
          },
        },
      },
    });
  },

  getObrBindingAccessContext(id: string) {
    return prisma.character.findUnique({
      where: { id },
      select: {
        userId: true,
        sessionId: true,
        party: { select: { ownerUserId: true, obrRoomId: true } },
      },
    });
  },

  /** Ids from `ids` whose character belongs to the party attached to this OBR room. */
  async filterCharacterIdsInRoomParty(
    ids: string[],
    roomId: string
  ): Promise<string[]> {
    const rows = await prisma.character.findMany({
      where: { id: { in: ids }, party: { obrRoomId: roomId } },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  },

  /**
   * Writes a character update. With `expectedUpdatedAt` it writes only while the character is still at
   * that version; with `saveId` it records a receipt in the same transaction, so a retry of a save that
   * landed reads as `replayed` and writes nothing, however late it arrives.
   */
  async update(
    id: string,
    data: Prisma.CharacterUpdateInput,
    guard?: { expectedUpdatedAt?: Date; saveId?: string }
  ): Promise<CharacterSaveOutcome> {
    const { expectedUpdatedAt, saveId } = guard ?? {};
    try {
      await prisma.$transaction(async (tx) => {
        if (saveId) {
          // Concurrent duplicates wait on this key; the loser sees the winner's receipt.
          // Receipts are never pruned: a manual Retry can come days later, and without its receipt it would overwrite newer saves.
          await tx.characterSaveReceipt.create({ data: { characterId: id, saveId } });
        }
        if (!expectedUpdatedAt) {
          await tx.character.update({ where: { id }, data });
          return;
        }
        const version = characterVersionGuard(expectedUpdatedAt);
        await tx.character.update({
          where: { id, updatedAt: version.condition },
          data: { ...data, updatedAt: version.next },
        });
      });
      return 'saved';
    } catch (err) {
      if (hasPrismaCode(err, 'P2002')) {
        return 'replayed';
      }
      if (hasPrismaCode(err, 'P2003')) {
        return 'missing';
      }
      if (!hasPrismaCode(err, 'P2025')) {
        throw err;
      }
    }
    if (!expectedUpdatedAt) {
      return 'missing';
    }
    return (await characterRepository.getOwnerId(id)) ? 'stale' : 'missing';
  },

  deleteById(id: string): Promise<{ count: number }> {
    return prisma.character.deleteMany({ where: { id } });
  },

  /** Runs `work` in one transaction with the character write operations bound to it. */
  /** Runs character writes atomically, taking the room lock first when `roomId` is given. */
  transaction<T>(
    work: (ops: CharacterTxOps) => Promise<T>,
    options?: { roomId?: string }
  ): Promise<T> {
    return prisma.$transaction(async (tx) => {
      if (options?.roomId) {
        await advisoryLock(tx, 'room', options.roomId);
      }
      return work(characterTxOps(tx));
    });
  },

  /** True if the user already owns at least one character. */
  async userHasCharacters(userId: string): Promise<boolean> {
    const row = await prisma.character.findFirst({
      where: { userId },
      select: { id: true },
    });
    return row !== null;
  },

  /**
   * Delete every character owned by `userId` except `keepId`. Enforces the
   * one-scvm-per-guest invariant when an anonymous session opts into replacing
   * its existing scvm (see character-service generate).
   */
  deleteOthersForUser(
    userId: string,
    keepId: string
  ): Promise<{ count: number }> {
    return prisma.character.deleteMany({
      where: { userId, id: { not: keepId } },
    });
  },

  findFullRow(id: string) {
    return prisma.character.findUnique({ where: { id } });
  },

  count(): Promise<number> {
    return prisma.character.count();
  },

  /** Classes for the creation gate with their untranslated text keys, in id order. */
  async listClassesByIds(ids: number[]) {
    if (ids.length === 0) {
      return [];
    }
    return prisma.class.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        nameKey: true,
        descriptionKey: true,
        languages: true,
      },
      orderBy: { id: 'asc' },
    });
  },

  listSummariesByUser(userId: string): Promise<CharacterSummaryRow[]> {
    return prisma.character.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        name: true,
        classId: true,
        currentHp: true,
        maxHp: true,
        partyId: true,
        joinedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  },

  /** Localized class display names for the given class ids. */
  async getClassNameMap(
    classIds: number[],
    locale: string
  ): Promise<Map<number, string>> {
    const map = new Map<number, string>();
    if (classIds.length === 0) {
      return map;
    }

    const classes = await prisma.class.findMany({
      where: { id: { in: classIds } },
      select: { id: true, name: true, nameKey: true },
    });

    const nameKeys = classes
      .map((c) => c.nameKey)
      .filter((k): k is string => k !== null);
    const translations =
      nameKeys.length > 0
        ? await prisma.translation.findMany({
            where: { locale, key: { in: nameKeys } },
            select: { key: true, value: true },
          })
        : [];

    const translationMap = new Map(translations.map((t) => [t.key, t.value]));
    for (const cls of classes) {
      map.set(
        cls.id,
        (cls.nameKey ? translationMap.get(cls.nameKey) : null) ?? cls.name
      );
    }
    return map;
  },
};
