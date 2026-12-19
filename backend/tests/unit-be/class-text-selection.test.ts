import assert from 'node:assert/strict';
import test from 'node:test';
import { classTextLookup, selectClassTexts } from '../../src/lib/class-translations.ts';

const witch = { nameKey: 'n', descriptionKey: 'd', name: 'Stored' };

test('authored text survives in both locales without a catalog connection', () => {
  const classes = [{ ...witch, languages: ['pl'] }];
  const rows = [{ locale: 'pl', key: 'n', value: 'Wiedźma' }];
  for (const locale of ['pl', 'en'] as const) {
    const plan = classTextLookup(locale, classes);
    assert.deepEqual(selectClassTexts(plan, rows), [{ name: 'Wiedźma', description: null }]);
  }
});

test('one lookup snapshots fallback eligibility per class even when entries share keys', () => {
  const languages = ['en'];
  const plan = classTextLookup('pl', [
    { ...witch, languages },
    { ...witch, languages: ['en', 'pl'] },
    { ...witch, languages: ['pl', 'en'] },
    { ...witch, languages: [] },
  ]);
  assert.deepEqual(plan.keys, ['n', 'd']);
  assert.deepEqual(plan.locales, ['pl', 'en']);

  // The caller can change its inputs while awaiting the catalog read.
  languages.push('pl');
  const results = selectClassTexts(plan, [
    { locale: 'en', key: 'n', value: 'Witch' },
    { locale: 'pl', key: 'n', value: 'Wiedźma' },
    { locale: 'en', key: 'd', value: 'Bog dweller' },
  ]);
  assert.deepEqual(results, [
    { name: 'Wiedźma', description: 'Bog dweller' },
    { name: 'Wiedźma', description: null },
    { name: 'Wiedźma', description: null },
    { name: 'Wiedźma', description: null },
  ]);
});

test('missing keys use stored defaults while an explicitly empty translation survives', () => {
  const plan = classTextLookup('en', [
    { ...witch, languages: ['pl'], nameKey: null },
    { ...witch, languages: ['pl'], descriptionKey: null },
  ]);
  assert.deepEqual(selectClassTexts(plan, [
    { locale: 'en', key: 'n', value: '' },
    { locale: 'pl', key: 'n', value: 'Wiedźma' },
  ]), [
    { name: 'Stored', description: null },
    { name: '', description: null },
  ]);
});
