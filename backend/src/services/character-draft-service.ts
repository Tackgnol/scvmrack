import type { SupportedLocale } from '../config/locales.js';
import { OSRandomEngine, Roller } from '@tackgnol/rpg-tools-roller';
import { translatedClassTexts } from './class-translations.js';
import { hydrateCharacterRow } from './get-character-full.js';
import type { DraftPreview } from '../schemas/draft.js';
import type { AbilityStat } from '../lib/ability-modifier-values.js';
import type { DraftSection, SectionSeeds } from '../lib/draft-section-values.js';
import { randomSectionSeeds, randomSeed } from '../adapters/seed-source.js';
import {
  type CharacterDraft,
  type ClasslessStatOption,
  normalizeDropLowestAbilities,
  seededRollerFor,
} from '../lib/draft-seeds.js';
import { characterRepository } from '../repositories/character-repository.js';
import { unauthorized } from '../errors.js';
import { rollCharacterData } from './character-generation.js';
import { classChoiceError, pickPoolClass } from './character-class-choice.js';
import {
  classPoolScopeFromQuery,
  resolvePartyClassPool,
} from './party-class-pool-service.js';
import {
  fail,
  ok,
  unexpected,
  type ServiceLogger,
  type ServiceResult,
} from './result.js';
import { sessionUserId, type AppSession } from './session.js';
import { sanitizeString } from '../utils.js';

export type DraftResult = {
  draft: CharacterDraft;
  preview: DraftPreview;
  classlessStatOptions?: ClasslessStatOption[];
};

type ClassSummary = {
  id: number;
  name: string | null;
  description: string | null;
};

type ClassList = { classes: ClassSummary[]; classlessEnabled: boolean };

function normalizedDraftName(raw: unknown): string | undefined {
  const name = sanitizeString(raw, 255);
  return name.length > 0 ? name : undefined;
}

/**
 * Stateless draft generation for the character creation flow. A draft is just
 * class choice plus per-section seeds; previews are rebuilt on demand.
 */
export function createCharacterDraftService(log: ServiceLogger) {
  async function buildDraftResult(
    draft: CharacterDraft,
    locale: string,
  ): Promise<DraftResult> {
    const classId = draft.classless ? null : draft.classId;
    const data = await rollCharacterData(
      classId,
      seededRollerFor(draft.seeds),
      { dropLowestAbilities: draft.dropLowestAbilities },
    );
    const { classlessStatOptions, ...rowData } = data;
    const name = normalizedDraftName(draft.name);
    if (name) {
      rowData.name = name;
    }
    const now = new Date();
    const preview = await hydrateCharacterRow(
      {
        ...rowData,
        id: null,
        storage: [],
        modifiers: [],
        notes: null,
        createdAt: now,
        updatedAt: now,
      },
      locale,
    );
    return {
      draft,
      preview,
      ...(classlessStatOptions ? { classlessStatOptions } : {}),
    };
  }


  return {
    async createDraft(input: {
      session: AppSession;
      inviteToken?: string | null;
      obrRoomId?: string | null;
      classId?: number | null;
      classless?: boolean;
      seeds?: SectionSeeds;
      name?: string | null;
      dropLowestAbilities?: AbilityStat[];
      locale: string;
    }): Promise<ServiceResult<DraftResult>> {
      if (!sessionUserId(input.session)) {
        return fail(unauthorized());
      }

      try {
        const pool = await resolvePartyClassPool(
          classPoolScopeFromQuery(input.inviteToken, input.obrRoomId)
        );
        if (!pool.ok) {
          return fail(pool.error);
        }
        const classless = input.classless === true;
        let classId: number | null = classless ? null : (input.classId ?? null);

        const unavailable = classChoiceError(pool.value, classless, classId);
        if (unavailable) {
          return fail(unavailable);
        }

        // Random class is a one-time choice recorded in the draft, not a
        // seeded section. Rehydrating the same draft keeps the chosen class.
        if (classId === null && !classless) {
          const picked = await pickPoolClass(pool.value, new Roller({ engine: new OSRandomEngine() }));
          if (!picked.ok) {
            return picked;
          }
          classId = picked.value;
        }

        const name = normalizedDraftName(input.name);
        const dropLowestAbilities = classless
          ? normalizeDropLowestAbilities(input.dropLowestAbilities)
          : undefined;
        const draft: CharacterDraft = {
          classId,
          classless,
          ...(name ? { name } : {}),
          ...(classless ? { dropLowestAbilities } : {}),
          seeds: input.seeds ?? randomSectionSeeds(),
        };
        return ok(await buildDraftResult(draft, input.locale));
      } catch (err) {
        return fail(
          unexpected(log, err, 'DRAFT_CREATE_FAILED', 'Failed to create character draft')
        );
      }
    },

    async rerollSection(input: {
      session: AppSession;
      inviteToken?: string | null;
      obrRoomId?: string | null;
      draft: CharacterDraft;
      section: DraftSection;
      locale: string;
    }): Promise<ServiceResult<DraftResult>> {
      if (!sessionUserId(input.session)) {
        return fail(unauthorized());
      }

      try {
        const pool = await resolvePartyClassPool(
          classPoolScopeFromQuery(input.inviteToken, input.obrRoomId)
        );
        if (!pool.ok) {
          return fail(pool.error);
        }
        // A draft without a class rolls classless, so it needs Classless allowed.
        const classless = input.draft.classless || input.draft.classId === null;
        const unavailable = classChoiceError(pool.value, classless, classless ? null : input.draft.classId);
        if (unavailable) {
          return fail(unavailable);
        }
        const dropLowestAbilities = input.draft.classless
          ? normalizeDropLowestAbilities(input.draft.dropLowestAbilities)
          : undefined;

        const name = input.section === 'name'
          ? undefined
          : normalizedDraftName(input.draft.name);
        const draft: CharacterDraft = {
          classId: input.draft.classId,
          classless: input.draft.classless,
          ...(name ? { name } : {}),
          ...(input.draft.classless ? { dropLowestAbilities } : {}),
          seeds: { ...input.draft.seeds, [input.section]: randomSeed() },
        };
        return ok(await buildDraftResult(draft, input.locale));
      } catch (err) {
        return fail(
          unexpected(log, err, 'DRAFT_REROLL_FAILED', 'Failed to re-roll draft section')
        );
      }
    },

    async listClasses(input: {
      locale: SupportedLocale;
      inviteToken?: string | null;
      obrRoomId?: string | null;
    }): Promise<ServiceResult<ClassList>> {
      try {
        const pool = await resolvePartyClassPool(
          classPoolScopeFromQuery(input.inviteToken, input.obrRoomId)
        );
        if (!pool.ok) {
          return fail(pool.error);
        }
        const classes = await characterRepository.listClassesByIds(pool.value.classIds);
        const texts = await translatedClassTexts(input.locale, classes);
        return ok({
          classes: classes.map((c, i) => ({ id: c.id, ...texts[i] })),
          classlessEnabled: pool.value.classlessEnabled,
        });
      } catch (err) {
        return fail(
          unexpected(log, err, 'CLASS_LIST_FAILED', 'Failed to list classes')
        );
      }
    },
  };
}
