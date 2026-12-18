import type {
  AbilityDraft,
  ClassDraft,
  ClassItemDraft,
  ClassItemType,
  ClassLanguage,
  Localized,
  StatDice,
} from "@/api/classes";
import type { TFunction } from "i18next";
import { signed } from "@/utils/signed";
import { clampAbilityScore, statToModifier } from "@/utils/stats";
import type {
  CreatorIssue,
  CreatorStep,
  GrantSlot,
} from "./creatorShared.models";

export const CLASS_ITEM_TYPES = ["weapon", "armor", "gear", "pet"] as const satisfies readonly ClassItemType[];

// Mirrors backend/src/lib/class-draft-values.ts so the creator can warn as the GM types; the server enforces them
// and backendParity.test.ts fails if the two drift.
export const LIMIT_LIST = 20;
export const LIMIT_TEXT = 1500;
export const LIMIT_NAME = 100;
/** Dice an ability's reference table can use; the table has one row per face. */
export const TABLE_DICE = [2, 3, 4, 6, 8, 10, 12] as const satisfies readonly NonNullable<ClassDraft["abilities"][number]["table"]>["die"][];
/** Dice a stat can roll. */
export const STAT_DIE_FACES = [4, 6, 8, 10, 12] as const satisfies readonly ClassDraft["stats"]["strength"]["faces"][];
/** Dice the omen roll can use. */
export const OMEN_DICE = [2, 4, 6] as const satisfies readonly ClassDraft["omenDie"][];
/** Dice a starting weapon roll can use. */
export const WEAPON_DICE = [4, 6, 8, 10] as const satisfies readonly ClassDraft["weaponDie"][];
/** Dice a starting armor roll can use. */
export const ARMOR_DICE = [2, 3, 4] as const satisfies readonly ClassDraft["armorDie"][];
/** Dice the starting silver roll can use. */
export const SILVER_DICE = [4, 6] as const satisfies readonly ClassDraft["silver"]["faces"][];
/** Dice a pet's action can roll. */
export const PET_ACTION_DICE = [2, 4, 6, 8, 10] as const satisfies readonly ClassDraft["items"][number]["pet"]["actionDie"][];
/** Armor tiers: light, medium, heavy. */
export const ARMOR_TIERS = [1, 2, 3] as const satisfies readonly ClassDraft["items"][number]["armor"]["tier"][];

/** The creator's steps in order: Class Items come before Abilities, so abilities can grant them. */
export const STEPS: CreatorStep[] = [
  "identity",
  "stats",
  "items",
  "abilities",
  "origins",
  "gettingBetter",
  "review",
];

export const MAX_MODIFIERS = 6;
/** Turns a pasted zine list into clean rows, dropping common roll-table headers and numbering. */
export function zineRows(value: string): string[] {
  const rows = value
    .split(/\r?\n/)
    .map((line) =>
      line.replace(/^\s*(?:\d+\s*(?:[.):]|-)|[-*•])\s*/, "").trim(),
    )
    .filter(Boolean);
  return /^d\d+\b/i.test(rows[0] ?? "") ? rows.slice(1) : rows;
}

/** Splits zine ability lines such as `Name: rules`, preserving abbreviations like `St.` and `Mt.`. */
export function zineAbilities(
  value: string,
): Array<{ name: string; text: string }> {
  return zineRows(value).map((row) => {
    const marked = row.match(/^(.+?)\s*(?::|—)\s*(.+)$/);
    if (marked) {
      return { name: marked[1].trim(), text: marked[2].trim() };
    }
    const sentence = row.match(/^(.+?)\.\s+(.+)$/);
    if (sentence && !/(?:\bSt|\bMt)$/i.test(sentence[1])) {
      return { name: sentence[1].trim(), text: sentence[2].trim() };
    }
    return { name: row, text: "" };
  });
}

const empty = (): Localized => ({ en: "", pl: "" });
const bookStat = (): StatDice => ({
  count: 3,
  faces: 6,
  modifier: 0,
  dropLowest: false,
});

/** A new class: the book's defaults and no text yet. */
export function blankDraft(): ClassDraft {
  return {
    languages: ["en"],
    name: empty(),
    description: empty(),
    stats: {
      strength: bookStat(),
      agility: bookStat(),
      presence: bookStat(),
      toughness: bookStat(),
    },
    hpDie: 8,
    omenDie: 2,
    weaponDie: 10,
    armorDie: 4,
    silver: { count: 2, faces: 6, multiplier: 10 },
    origins: [],
    abilities: [],
    randomAbilityCount: 0,
    items: [],
    gettingBetterRule: "book",
    gettingBetterNote: empty(),
  };
}

/** How a stat is rolled, in book notation: `3d6 −1`, `best 3 of 4d6`. */
export function formulaText(stat: StatDice): string {
  const mod = stat.modifier ? ` ${signed(stat.modifier)}` : "";
  const dice = `${stat.count}d${stat.faces}`;
  return stat.dropLowest && stat.count > 1
    ? `best ${stat.count - 1} of ${dice}${mod}`
    : `${dice}${mod}`;
}

/** The lowest and highest score a stat can roll, and their modifiers. */
export function statRange(stat: StatDice) {
  const kept = stat.dropLowest && stat.count > 1 ? stat.count - 1 : stat.count;
  const low = clampAbilityScore(kept + stat.modifier);
  const high = clampAbilityScore(kept * stat.faces + stat.modifier);
  return {
    low,
    high,
    modLow: statToModifier(low),
    modHigh: statToModifier(high),
  };
}

/** The element id of the field at a draft path, so issues and re-renders can focus it. */
export function fieldId(path: string): string {
  return `cc-${path.replace(/\./g, "-")}`;
}

function missingTextIssues(
  value: Localized,
  base: string,
  step: CreatorStep,
  key: string,
  languages: readonly ClassLanguage[],
  params: Record<string, unknown> = {},
): CreatorIssue[] {
  return languages
    .filter((language) => !value[language].trim())
    .map((language) => ({
      key,
      params: { ...params, language },
      step,
      language,
      path: `${base}.${language}`,
    }));
}

function identityIssues(draft: ClassDraft): CreatorIssue[] {
  return [
    ...missingTextIssues(
      draft.name,
      "name",
      "identity",
      "creator.issues.missingName",
      draft.languages,
    ),
    ...missingTextIssues(
      draft.description,
      "description",
      "identity",
      "creator.issues.missingDescription",
      draft.languages,
    ),
  ];
}

function abilityIssues(draft: ClassDraft): CreatorIssue[] {
  const issues: CreatorIssue[] = [];
  draft.abilities.forEach((ability, i) => {
    const named = ability.name[draft.languages[0]].trim();
    const params = { n: i + 1, name: named };
    issues.push(
      ...missingTextIssues(
        ability.name,
        `abilities.${i}.name`,
        "abilities",
        "creator.issues.missingAbilityName",
        draft.languages,
        params,
      ),
    );
    issues.push(
      ...missingTextIssues(
        ability.text,
        `abilities.${i}.text`,
        "abilities",
        named
          ? "creator.issues.missingAbilityText"
          : "creator.issues.missingAbilityTextUnnamed",
        draft.languages,
        params,
      ),
    );
    ability.table?.rows.forEach((row, roll) => {
      issues.push(
        ...missingTextIssues(
          row.text,
          `abilities.${i}.table.rows.${roll}.text`,
          "abilities",
          "creator.issues.missingTableRow",
          draft.languages,
          { ...params, roll: roll + 1 },
        ),
      );
    });
    const seen = new Set<string>();
    ability.modifiers.forEach((modifier, m) => {
      const id = JSON.stringify([
        modifier.statistic,
        modifier.value,
        [...modifier.exclude].sort(),
      ]);
      if (seen.has(id)) {
        issues.push({
          key: "creator.issues.duplicateModifier",
          params: { n: i + 1, name: named || i + 1 },
          step: "abilities",
          path: `abilities.${i}.modifiers.${m}.statistic`,
        });
      }
      seen.add(id);
    });
  });
  return issues;
}

/** Two independent passes over `draft.items`: missing names and ungranted items. Order matches the original. */
function itemIssues(draft: ClassDraft): CreatorIssue[] {
  const issues: CreatorIssue[] = [];
  draft.items.forEach((item, i) => {
    issues.push(
      ...missingTextIssues(
        item.name,
        `items.${i}.name`,
        "items",
        "creator.issues.missingItemName",
        draft.languages,
        { n: i + 1 },
      ),
    );
  });
  draft.items.forEach((item, i) => {
    if (!granterOf(draft, item.ref)) {
      issues.push({
        key: "creator.issues.itemNotGranted",
        params: { name: item.name[draft.languages[0]] || i + 1 },
        step: "abilities",
        path: `items.${i}.grant`,
      });
    }
  });
  return issues;
}

function poolIssues(draft: ClassDraft): CreatorIssue[] {
  const pool = randomPoolSize(draft);
  if (draft.randomAbilityCount > pool) {
    return [
      {
        key: "creator.issues.poolTooSmall",
        params: { count: draft.randomAbilityCount, pool },
        step: "abilities",
        path: "randomAbilityCount",
      },
    ];
  }
  return [];
}

function originIssues(draft: ClassDraft): CreatorIssue[] {
  const issues: CreatorIssue[] = [];
  draft.origins.forEach((origin, i) => {
    issues.push(
      ...missingTextIssues(
        origin,
        `origins.${i}`,
        "origins",
        "creator.issues.missingOrigin",
        draft.languages,
        { n: i + 1 },
      ),
    );
  });
  if (draft.origins.length === 0) {
    issues.push({
      key: "creator.issues.noOrigin",
      params: {},
      step: "origins",
      path: "origins.add",
    });
  }
  return issues;
}

function specialistIssues(draft: ClassDraft): CreatorIssue[] {
  if (draft.gettingBetterRule === "specialist" && !specialistAllowed(draft)) {
    return [
      {
        key: "creator.issues.specialistPool",
        params: {},
        step: "gettingBetter",
        path: "gettingBetterRule",
      },
    ];
  }
  return [];
}

/** Everything that blocks saving, each knowing the step, language and field to fix it in. */
export function draftIssues(draft: ClassDraft): CreatorIssue[] {
  return [
    ...identityIssues(draft),
    ...abilityIssues(draft),
    ...itemIssues(draft),
    ...poolIssues(draft),
    ...originIssues(draft),
    ...specialistIssues(draft),
  ];
}

export const STEP_TITLE_ID = "step-title";

/**
 * Focuses the control at a draft path, or the step title when null, once the
 * render the current event triggers has drawn it. A radio group focuses its
 * chosen radio.
 */
export function focusAfterRender(path: string | null): void {
  requestAnimationFrame(() => focusPath(path));
}

function focusPath(path: string | null): void {
  const target = document.getElementById(
    path === null ? STEP_TITLE_ID : fieldId(path),
  );
  if (!target) {
    return;
  }
  const radio =
    target.getAttribute("role") === "radiogroup"
      ? target.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')
      : null;
  (radio ?? target).focus();
  if (path === null) {
    window.scrollTo?.({ top: 0 });
  }
}

/** How many issues are missing text in `language`, on one step or across all. */
export function missingCount(
  issues: CreatorIssue[],
  language: ClassLanguage,
  step?: CreatorStep,
): number {
  return issues.filter(
    (i) => i.language === language && (!step || i.step === step),
  ).length;
}

/** How many abilities are in the random pool. */
export function randomPoolSize(draft: ClassDraft): number {
  return draft.abilities.filter((a) => a.random).length;
}

/** Specialist rerolls specialties from the pool, so it needs one more random ability than each scvm rolls. */
export function specialistAllowed(draft: ClassDraft): boolean {
  return randomPoolSize(draft) >= draft.randomAbilityCount + 1;
}

/** A random ability's number in the pool (1-based, in list order); null for a fixed one. */
export function randomNumber(draft: ClassDraft, index: number): number | null {
  if (!draft.abilities[index]?.random) {
    return null;
  }
  return draft.abilities.slice(0, index + 1).filter((a) => a.random).length;
}

/** The ability card a draft path points into, e.g. `abilities.3.name.pl` → 3. */
export function abilityIndexOf(path: string): number | null {
  const match = /^abilities\.(\d+)\./.exec(path);
  return match ? Number(match[1]) : null;
}

/** A new ability, fixed unless said otherwise, with no text yet. */
export function blankAbility(random = false): AbilityDraft {
  return {
    random,
    name: empty(),
    text: empty(),
    modifiers: [],
    grantItem: null,
    grantPet: null,
    table: null,
  };
}

/**
 * The draft with the keys the save gave it: new origins and abilities by position (an entry
 * already keyed keeps its key), new Class Items and their grants by the server's `savedRefs`.
 */
export function withSavedKeys(
  current: ClassDraft,
  saved: ClassDraft,
  savedRefs: Record<string, string>,
): ClassDraft {
  const fill = <T extends { key?: string }>(
    list: T[],
    keyed: Array<{ key?: string }>,
  ): T[] =>
    list.map((entry, i) =>
      entry.key || !keyed[i]?.key ? entry : { ...entry, key: keyed[i].key },
    );
  const savedRef = (ref: string | null) => (ref ? (savedRefs[ref] ?? ref) : null);
  const items = current.items.map((item) => ({ ...item, ref: savedRef(item.ref) ?? item.ref }));
  return {
    ...current,
    origins: fill(current.origins, saved.origins),
    abilities: fill(current.abilities, saved.abilities).map((ability) => ({
      ...ability,
      grantItem: savedRef(ability.grantItem),
      grantPet: savedRef(ability.grantPet),
    })),
    items,
  };
}

/** A new Class Item of a type, with the book's usual numbers and no text yet. */
export function blankClassItem(type: ClassItemType): ClassItemDraft {
  return {
    ref: `new:${crypto.randomUUID()}`,
    type,
    name: empty(),
    description: empty(),
    value: 0,
    weapon: {
      diceCount: 1,
      diceFaces: 6,
      damageModifier: 0,
      reach: "melee",
      ammo: "none",
      ammoCount: 10,
      ammoName: "",
      modifiers: [],
    },
    armor: { tier: 1, modifiers: [] },
    gear: {
      kind: "carried",
      uses: 0,
      effect: "text",
      effectDie: 6,
      statuses: [],
    },
    pet: { hp: 4, actionDie: 4, action: "attack", humanoid: false, buffs: [] },
  };
}

/** The grant slot an item of a type sits in: pets in the pet slot, everything else in the item slot. */
export const slotFor = (type: ClassItemType): GrantSlot =>
  type === "pet" ? "grantPet" : "grantItem";

/** The ability (and slot) that grants an item, or null when it waits for one. */
export function granterOf(
  draft: ClassDraft,
  ref: string,
): { index: number; slot: GrantSlot | "table"; row?: number } | null {
  for (const [index, ability] of draft.abilities.entries()) {
    if (ability.grantItem === ref) {
      return { index, slot: "grantItem" };
    }
    if (ability.grantPet === ref) {
      return { index, slot: "grantPet" };
    }
    const row = ability.table?.rows.findIndex((entry) => entry.itemRef === ref);
    if (row !== undefined && row >= 0) {
      return { index, slot: "table", row };
    }
  }
  return null;
}

type StampSay = (
  key: string,
  fallback: string,
  params?: Record<string, unknown>,
) => string;

function makeStampSay(t?: TFunction): StampSay {
  return (key, fallback, params) => {
    if (t) {
      return t(`creator.items.stamp.${key}`, fallback, params);
    }
    return fallback.replace(/\{\{(\w+)\}\}/g, (_, k) => String(params?.[k]));
  };
}

function weaponAmmoStamp(
  weapon: ClassItemDraft["weapon"],
  say: StampSay,
): string | null {
  if (weapon.reach !== "ranged" || weapon.ammo === "none") {
    return null;
  }
  if (weapon.ammo === "endless") {
    return say("endless", "endless ammo");
  }
  const label = weapon.ammoName.trim() || say("ammo", "ammo");
  return `${weapon.ammoCount} ${label.toLowerCase()}`;
}

function weaponStamp(weapon: ClassItemDraft["weapon"], say: StampSay): string {
  const modifier = weapon.damageModifier
    ? ` ${signed(weapon.damageModifier)}`
    : "";
  const parts = [
    `${weapon.diceCount}d${weapon.diceFaces}${modifier}`,
    say(weapon.reach, weapon.reach),
  ];
  const ammo = weaponAmmoStamp(weapon, say);
  if (ammo !== null) {
    parts.push(ammo);
  }
  return parts.join(" · ");
}

function petStamp(pet: ClassItemDraft["pet"], say: StampSay): string {
  const action =
    pet.action === "buff"
      ? say("buff", "d{{die}} buff", { die: pet.actionDie })
      : say("attack", "d{{die}} attack", { die: pet.actionDie });
  const parts = [say("hp", "{{hp}} HP", { hp: pet.hp }), action];
  if (pet.humanoid) {
    parts.push(say("humanoid", "humanoid"));
  }
  return parts.join(" · ");
}

function gearStamp(gear: ClassItemDraft["gear"], say: StampSay): string {
  const parts = [say(gear.kind, gear.kind)];
  if (gear.uses) {
    parts.push(say("uses", "{{count}} uses", { count: gear.uses }));
  }
  if (gear.effect === "damage") {
    parts.push(say("damage", "d{{die}} damage", { die: gear.effectDie }));
  }
  if (gear.effect === "die") {
    parts.push(say("effect", "d{{die}} effect", { die: gear.effectDie }));
  }
  return parts.join(" · ");
}

/** An item's one-line result stamp, e.g. `2d4 +1 · melee`. Words come from `t` when given. */
export function itemStamp(item: ClassItemDraft, t?: TFunction): string {
  const say = makeStampSay(t);
  switch (item.type) {
    case "weapon":
      return weaponStamp(item.weapon, say);
    case "armor":
      return say("armorTier", "armor tier {{tier}}", { tier: item.armor.tier });
    case "pet":
      return petStamp(item.pet, say);
    case "gear":
      return gearStamp(item.gear, say);
  }
}

/**
 * The draft with item `index` changed to `type`. Name, description, value and
 * every type's numbers stay; the grant moves to the matching slot of the same
 * ability, or is cleared (the item waits) when that slot is taken.
 */
export function changeItemType(
  draft: ClassDraft,
  index: number,
  type: ClassItemType,
): ClassDraft {
  const item = draft.items[index];
  if (item.type === type) {
    return draft;
  }
  const granter = granterOf(draft, item.ref);
  const to = slotFor(type);
  const abilities = draft.abilities.map((ability, i) => {
    if (
      !granter ||
      i !== granter.index ||
      granter.slot === "table" ||
      granter.slot === to
    ) {
      return ability;
    }
    const moved = { ...ability, [granter.slot]: null };
    return moved[to] ? moved : { ...moved, [to]: item.ref };
  });
  return {
    ...draft,
    abilities,
    items: draft.items.map((it, i) => (i === index ? { ...it, type } : it)),
  };
}

/** The draft without item `index` and without any grant of it. */
export function removeItem(draft: ClassDraft, index: number): ClassDraft {
  const ref = draft.items[index].ref;
  return {
    ...draft,
    items: draft.items.filter((_, i) => i !== index),
    abilities: draft.abilities.map((a) => ({
      ...a,
      grantItem: a.grantItem === ref ? null : a.grantItem,
      grantPet: a.grantPet === ref ? null : a.grantPet,
      table: a.table && {
        ...a.table,
        rows: a.table.rows.map((row) =>
          row.itemRef === ref ? { ...row, itemRef: null } : row,
        ),
      },
    })),
  };
}

/** The item card a draft path points into, e.g. `items.2.name.en` → 2. */
export function itemIndexOf(path: string): number | null {
  const match = /^items\.(\d+)\./.exec(path);
  return match ? Number(match[1]) : null;
}
