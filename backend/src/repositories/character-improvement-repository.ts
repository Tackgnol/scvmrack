import { Prisma } from '@prisma/client';

import type { CharacterUpdateData } from './character-repository.js';

/** A JSON column's value in the shape a write accepts. */
export type JsonWrite = Prisma.InputJsonValue;
import prisma from '../lib/prisma.js';
import type { AbilityGrants } from '../lib/class-grants.js';
import type { AbilityOrder } from '../lib/ability-order.js';
import type { GettingBetterRule } from '../lib/class-enum-values.js';
import { advisoryLock } from './advisory-lock.js';
import { characterVersionGuard } from './character-tx.js';

export type ImprovementCharacterRow = {
  id: string;
  userId: string | null;
  sessionId: string | null;
  classId: number | null;
  maxHp: number;
  silver: number | null;
  strength: number;
  agility: number;
  presence: number;
  toughness: number;
  abilities: unknown;
  equipment: unknown;
  updatedAt: Date;
  partyId: string | null;
};

export type CharacterImprovementRow = {
  id: string;
  characterId: string;
  sequence: number;
  rolledDraft: unknown;
  applied: unknown | null;
  snapshotHash: string;
  createdAt: Date;
  updatedAt: Date;
  appliedAt: Date | null;
};

export type ClassAbilityRow = AbilityGrants & AbilityOrder & {
  key: string;
  isRandom: boolean | null;
};

export type ClassGettingBetterRow = {
  gettingBetterRule: GettingBetterRule;
  gettingBetterNoteKey: string | null;
  languages: string[];
};

export type LatestClassImprovementCatalogRow = ClassGettingBetterRow & {
  abilities: ClassAbilityRow[];
};

export type ScrollCatalogRow = {
  key: string;
  roll: number | null;
  tags: string[];
};

export type ApplyImprovementInput = {
  characterId: string;
  improvementId: string;
  expectedUpdatedAt: Date;
  requiredObrBinding?: { roomId: string; playerId: string };
  characterData: CharacterUpdateData;
  applied: Prisma.InputJsonValue;
};

export const characterImprovementRepository = {
  getCharacterForImprovement(
    characterId: string
  ): Promise<ImprovementCharacterRow | null> {
    return prisma.character.findUnique({
      where: { id: characterId },
      select: {
        id: true,
        userId: true,
        sessionId: true,
        classId: true,
        maxHp: true,
        silver: true,
        strength: true,
        agility: true,
        presence: true,
        toughness: true,
        abilities: true,
        equipment: true,
        updatedAt: true,
        partyId: true,
      },
    }) as Promise<ImprovementCharacterRow | null>;
  },

  findActive(characterId: string): Promise<CharacterImprovementRow | null> {
    return prisma.characterImprovement.findFirst({
      where: { characterId, appliedAt: null },
      orderBy: { createdAt: 'desc' },
    }) as Promise<CharacterImprovementRow | null>;
  },

  findActiveById(
    characterId: string,
    improvementId: string
  ): Promise<CharacterImprovementRow | null> {
    return prisma.characterImprovement.findFirst({
      where: { id: improvementId, characterId, appliedAt: null },
    }) as Promise<CharacterImprovementRow | null>;
  },

  countApplied(characterId: string): Promise<number> {
    return prisma.characterImprovement.count({
      where: { characterId, appliedAt: { not: null } },
    });
  },

  createActive(
    characterId: string,
    sequence: number,
    rolledDraft: Prisma.InputJsonValue,
    snapshotHash: string
  ): Promise<CharacterImprovementRow> {
    return prisma.characterImprovement.create({
      data: {
        characterId,
        sequence,
        rolledDraft,
        snapshotHash,
      },
    }) as Promise<CharacterImprovementRow>;
  },

  async updateRolledDraft(
    characterId: string,
    improvementId: string,
    rolledDraft: Prisma.InputJsonValue,
    snapshotHash: string
  ): Promise<CharacterImprovementRow | null> {
    const result = await prisma.characterImprovement.updateMany({
      where: { id: improvementId, characterId, appliedAt: null },
      data: { rolledDraft, snapshotHash },
    });

    if (result.count === 0) {
      return null;
    }

    return this.findActiveById(characterId, improvementId);
  },

  findScrolls(kind: 'sacred' | 'unclean'): Promise<ScrollCatalogRow[]> {
    return prisma.equipment.findMany({
      where: { tags: { hasEvery: ['scroll', kind] } },
      select: { key: true, roll: true, tags: true },
      orderBy: { roll: 'asc' },
    }) as Promise<ScrollCatalogRow[]>;
  },

  async findLatestClassCatalog(
    classId: number
  ): Promise<LatestClassImprovementCatalogRow | null> {
    const current = await prisma.class.findUnique({
      where: { id: classId },
      select: { lineageId: true },
    });
    if (!current) {
      return null;
    }

    const latest = await prisma.class.findFirst({
      where: { lineageId: current.lineageId },
      orderBy: { version: 'desc' },
      select: { id: true, gettingBetterRule: true, gettingBetterNoteKey: true, languages: true },
    });
    if (!latest) {
      return null;
    }

    const abilities = await prisma.ability.findMany({
      where: { classId: latest.id },
      select: { key: true, position: true, id: true, isRandom: true, grantItemKey: true, grantPetKey: true },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    }) as ClassAbilityRow[];
    return { ...latest, abilities };
  },

  async applyInTransaction(
    input: ApplyImprovementInput
  ): Promise<'applied' | 'missing' | 'stale' | 'forbidden'> {
    try {
      return await prisma.$transaction(async (tx) => {
        if (input.requiredObrBinding) {
          // Serialize with room binding mutations so an unbind/reassignment
          // revokes an in-flight Owlbear-authorized apply before it writes.
          await advisoryLock(tx, 'room', input.requiredObrBinding.roomId);
          const binding = await tx.obrPlayerCharacterBinding.findUnique({
            where: {
              obrRoomId_obrPlayerId: {
                obrRoomId: input.requiredObrBinding.roomId,
                obrPlayerId: input.requiredObrBinding.playerId,
              },
            },
            select: { characterId: true },
          });
          if (binding?.characterId !== input.characterId) {
            return 'forbidden' as const;
          }
        }

        const improvement = await tx.characterImprovement.updateMany({
          where: {
            id: input.improvementId,
            characterId: input.characterId,
            appliedAt: null,
          },
          data: {
            applied: input.applied,
            appliedAt: new Date(),
          },
        });

        if (improvement.count === 0) {
          return 'missing' as const;
        }

        // A failed version check throws, rolling back the improvement claim too.
        const version = characterVersionGuard(input.expectedUpdatedAt);
        await tx.character.update({
          where: { id: input.characterId, updatedAt: version.condition },
          data: { ...input.characterData, updatedAt: version.next },
          select: { id: true },
        });
        return 'applied' as const;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return 'stale';
      }
      throw error;
    }
  },
};
