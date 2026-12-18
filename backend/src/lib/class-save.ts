import type { ClassDraft } from './class-draft.js';

/** Only unreferenced versions may be rewritten or pruned (ADR 0001). */
export function replaceableVersions(ids: number[], played: Set<number>, moderated: Set<number>): number[] {
  return ids.filter((id) => !played.has(id) && !moderated.has(id));
}

/** Collect the item and pet keys granted by abilities. Draft-local items need no catalog lookup. */
export function abilityCatalogReferences(draft: ClassDraft) {
  const ownRefs = new Set(draft.items.map((item) => item.ref));
  return draft.abilities.flatMap((ability, i) =>
    (
      [
        ['item', ability.grantItem],
        ['pet', ability.grantPet],
      ] as const
    ).flatMap(([slot, key]) =>
      key && !ownRefs.has(key) ? [{ ability, i, key, slot }] : []
    )
  );
}

export function catalogItemReferenceProblems(
  draft: ClassDraft,
  references: ReturnType<typeof abilityCatalogReferences>,
  typeByKey: ReadonlyMap<string, string>,
): string[] {
  return references.flatMap(({ ability, i, key, slot }) => {
    const itemType = typeByKey.get(key);
    const who = ability.name[draft.languages[0]].trim() || `ability ${i + 1}`;
    if (!itemType) {
      return `Ability “${who}” grants an unavailable catalog item`;
    }
    if ((itemType === 'pet') !== (slot === 'pet')) {
      return `Ability “${who}” holds a ${
        itemType === 'pet' ? 'pet' : 'non-pet'
      } catalog item in its ${slot} slot`;
    }
    return [];
  });
}
