import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const queries: Array<{ keys: string[]; locales: string[] }> = [];
const lookups: Array<{ locale: string; keys: string[] }> = [];
beforeEach(() => {
  queries.length = 0;
  lookups.length = 0;
});

const rows = [
  { locale: 'pl', key: 'class.a.name', value: 'Wiedźma' },
  { locale: 'en', key: 'class.a.name', value: 'Witch' },
  { locale: 'en', key: 'cc.7.name', value: 'Bog Witch' },
  { locale: 'en', key: 'cc.7.description', value: 'The mire keeps.' },
];
mock.module('../../src/repositories/catalog-repository.js', {
  namedExports: {
    catalogRepository: {
      findTranslations: async (locale: string, keys: string[]) => {
        if (locale === 'failed') {
          throw new Error('catalog unavailable');
        }
        lookups.push({ locale, keys });
        return rows.filter((row) => row.locale === locale && keys.includes(row.key));
      },
      findTranslationsMultiLocale: async (keys: string[], locales: string[]) => {
        queries.push({ keys, locales });
        return rows.filter((row) => keys.includes(row.key) && locales.includes(row.locale));
      },
    },
  },
});

const { translatedClassTexts, findTranslationsWithAuthoredFallback } = await import('../../src/services/class-translations.js');

test('a class list is translated in one query, falling back to each class’s authored language', async () => {
  const texts = await translatedClassTexts('pl', [
    { name: 'Witch', nameKey: 'class.a.name', descriptionKey: null, languages: ['en', 'pl'] },
    { name: 'Bog Witch', nameKey: 'cc.7.name', descriptionKey: 'cc.7.description', languages: ['en'] },
    { name: 'Stored', nameKey: 'cc.8.name', descriptionKey: 'cc.8.description', languages: ['pl'] },
  ]);

  assert.deepEqual(texts, [
    { name: 'Wiedźma', description: null },
    { name: 'Bog Witch', description: 'The mire keeps.' },
    { name: 'Stored', description: null },
  ]);
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0].locales, ['pl', 'en']);
});

test('only missing distinct keys require a second lookup in the authored language', async () => {
  const keys = ['class.a.name', 'cc.7.name', 'cc.7.name'];
  const texts = await findTranslationsWithAuthoredFallback('pl', ['en'], keys);
  assert.deepEqual([...texts], [['class.a.name', 'Wiedźma'], ['cc.7.name', 'Bog Witch']]);
  assert.deepEqual(lookups, [
    { locale: 'pl', keys: ['class.a.name', 'cc.7.name'] },
    { locale: 'en', keys: ['cc.7.name'] },
  ]);
  await findTranslationsWithAuthoredFallback('pl', ['en'], ['class.a.name']);
  assert.equal(lookups.length, 3);
});

test('one list read preserves duplicate classes, order and stored fallback names', async () => {
  const one = { name: 'Stored', nameKey: 'cc.7.name', descriptionKey: 'absent', languages: ['en'] };
  const texts = await translatedClassTexts('pl', [one, { ...one, languages: ['en', 'pl'] }, one]);
  assert.deepEqual(texts, [
    { name: 'Bog Witch', description: null },
    { name: 'Stored', description: null },
    { name: 'Bog Witch', description: null },
  ]);
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0].keys, ['cc.7.name', 'absent']);
});

test('lookup failure propagates to the calling operation', async () => {
  await assert.rejects(findTranslationsWithAuthoredFallback('failed', ['en'], ['key']), /catalog unavailable/);
});
