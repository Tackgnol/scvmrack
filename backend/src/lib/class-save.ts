import type { ClassDraft } from './class-draft.js';

/** Only unreferenced versions may be rewritten or pruned (ADR 0001). */
export function replaceableVersions(ids: number[], played: Set<number>, moderated: Set<number>): number[] {
  return ids.filter((id) => !played.has(id) && !moderated.has(id));
}

/** Class Items are validated with the draft itself. Only shared grants need a lookup. */
export function catalogGrants(draft: ClassDraft) {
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

export function catalogGrantProblems(
  draft: ClassDraft,
  grants: ReturnType<typeof catalogGrants>,
  typeByKey: ReadonlyMap<string, string>,
): string[] {
  return grants.flatMap(({ ability, i, key, slot }) => {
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
