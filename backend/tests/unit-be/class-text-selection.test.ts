import assert from 'node:assert/strict';
import test from 'node:test';
import { selectClassTexts } from '../../src/lib/class-translations.ts';

test('authored text survives in both locales without a catalog connection', () => {
  const classes = [{ languages: ['pl'], nameKey: 'n', descriptionKey: 'd', name: 'Stored' }];
  const rows = [{ locale: 'pl', key: 'n', value: 'Wiedźma' }];
  for (const locale of ['pl', 'en']) {
    assert.deepEqual(selectClassTexts(locale, classes, rows), [{ name: 'Wiedźma', description: null }]);
  }
});
