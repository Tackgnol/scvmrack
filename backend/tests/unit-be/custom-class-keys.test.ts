import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CUSTOM_CLASS_ABILITY_KEY_PATTERN,
  CUSTOM_CLASS_KEY_PREFIX,
  CUSTOM_CLASS_ORIGIN_KEY_PATTERN,
} from '../../src/lib/class-draft-values.ts';
import { isCustomClassKey } from '../../src/lib/class-model.ts';

// The patterns are written out rather than built from the prefix, so nothing but this
// test stops the two drifting apart.

test('each pattern accepts its own numbered key and nothing else', () => {
  const origin = new RegExp(CUSTOM_CLASS_ORIGIN_KEY_PATTERN);
  const ability = new RegExp(CUSTOM_CLASS_ABILITY_KEY_PATTERN);

  assert.ok(origin.test('cc.12.origin.3'));
  assert.ok(ability.test('cc.12.ability.3'));

  // The other kind, the Book's keys, and an unnumbered key are all rejected.
  assert.ok(!origin.test('cc.12.ability.3'));
  assert.ok(!ability.test('cc.12.origin.3'));
  assert.ok(!origin.test('classes.fugitive.origin.3'));
  assert.ok(!origin.test('cc.12.origin'));

  // The `.` separators are escaped, so they match a literal dot only.
  assert.ok(!origin.test('ccX12Xorigin.3'));
});

test('both patterns stay anchored to the prefix the rest of the code uses', () => {
  for (const pattern of [CUSTOM_CLASS_ORIGIN_KEY_PATTERN, CUSTOM_CLASS_ABILITY_KEY_PATTERN]) {
    const escaped = CUSTOM_CLASS_KEY_PREFIX.replace('.', '\\.');
    assert.ok(pattern.startsWith(`^${escaped}`), `${pattern} must start with ^${escaped}`);
    assert.ok(pattern.endsWith('$'), `${pattern} must be anchored at both ends`);
  }
});

test('a key the origin pattern accepts is a Custom Class key to the domain', () => {
  assert.equal(isCustomClassKey('cc.12.origin.3'), true);
  assert.equal(isCustomClassKey('classes.fugitive.origin.3'), false);
});
