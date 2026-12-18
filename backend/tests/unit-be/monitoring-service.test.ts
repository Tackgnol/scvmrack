import assert from 'node:assert/strict';
import test from 'node:test';

import { readEnvelopeTarget } from '../../src/lib/monitoring-envelope.js';
import { DEFAULT_PROJECT_IDS, parseProjectIds } from '../../src/services/monitoring-service.js';

const envelope = (dsn: unknown) =>
  `${JSON.stringify({ dsn })}\n{"type":"event"}\n{"message":"boom"}`;

test('the allow list falls back to the deployment default when unset', () => {
  assert.deepEqual([...parseProjectIds(undefined).projects].sort(), [...DEFAULT_PROJECT_IDS].sort());
  assert.deepEqual([...parseProjectIds('   ').projects].sort(), [...DEFAULT_PROJECT_IDS].sort());
});

test('a configured allow list replaces the default and ignores blank entries', () => {
  const { projects, rejected } = parseProjectIds(' 11, 12 ,, 11 ');
  assert.deepEqual([...projects].sort(), ['11', '12']);
  assert.deepEqual(rejected, []);
});

test('non-numeric project ids are rejected, so none can redirect the upstream path', () => {
  const { projects, rejected } = parseProjectIds('5,../..,6,%2e%2e,evil/7');
  assert.deepEqual([...projects].sort(), ['5', '6']);
  assert.deepEqual(rejected, ['../..', '%2e%2e', 'evil/7']);
  // Nothing but the surviving digits is honoured by the check itself.
  assert.equal(
    readEnvelopeTarget(envelope('https://key@glitchtip.test/../..'), projects),
    'UNKNOWN_SENTRY_PROJECT'
  );
});

test('a configured list that names nothing usable yields an empty set for the route to refuse', () => {
  const { projects, rejected } = parseProjectIds('nope,../..');
  assert.equal(projects.size, 0);
  assert.deepEqual(rejected, ['nope', '../..']);
});
