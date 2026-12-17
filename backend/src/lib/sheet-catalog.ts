import type { ClassVersionRef } from './class-model.js';
import type { SupportedLocale } from '../config/locales.js';

export type PetCatalogRow = {
  key: string;
  hp: number;
  tags: string[];
  actionDie: number[];
  buff: unknown;
};

export type EquipCatalogRow = {
  key: string;
  tags: string[];
  value: number | null;
  ammoType: string | null;
  defaultAmount: number | null;
};

export type WeaponCatalogRow = {
  key: string;
  dice: number[];
  tags: string[];
  value: number | null;
  ammoType: string | null;
  modifiers: unknown;
};

export type ArmorCatalogRow = {
  key: string;
  dice: number[];
  tags: string[];
  value: number | null;
  maxTier: number | null;
  modifiers: unknown;
};

export type ClassCatalogRow = Pick<ClassVersionRef, 'source' | 'visibility'> & {
  id: number;
  name: string;
  appendix: string | null;
  nameKey: string | null;
  descriptionKey: string | null;
  /** Never empty and only supported locales: the `classes_languages_check` constraint holds it to that. */
  languages: SupportedLocale[];
  creditWork: string | null;
  creditAuthor: string | null;
  ownerName: string | null;
  contentRemovedAt: Date | null;
  takenDownAt: Date | null;
};

export type AbilityTable = {
  abilityKey: string;
  die: number;
  rows: Array<{ roll: number; textKey: string; itemKey: string | null }>;
};

export type TranslationRow = {
  key: string;
  value: string;
};

export type MultiLocaleTranslationRow = {
  locale: string;
  key: string;
  value: string;
};

export type ClassAbilityModifierRow = {
  classId: number;
  abilityKey: string;
  value: number;
  source: string;
  statistic: string;
  exclude: unknown;
};
