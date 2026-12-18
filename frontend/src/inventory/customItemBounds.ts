// Bounds shared between the form (helper text + canSave gate) and the
// build step (parseInteger fallback). Single source of truth so the
// helper-text hints can't drift from what the persistence layer accepts.
export const FIELD_BOUNDS = {
  value: { min: 0, max: 1_000_000 },
  quantity: { min: 1, max: 50 },
  damageDie: { min: 1, max: 20 },
  ammoAmount: { min: 0, max: 999 },
  armorDie: { min: 1, max: 20 },
  armorTier: { min: 0, max: 4 },
  consumeBase: { min: 0, max: 50 },
  modifierValue: { min: -20, max: 20 },
} as const;

export type FieldName = keyof typeof FIELD_BOUNDS;
