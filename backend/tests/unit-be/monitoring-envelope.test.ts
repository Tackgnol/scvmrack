import assert from 'node:assert/strict';
import test from 'node:test';

import { readEnvelopeTarget } from '../../src/lib/monitoring-envelope.js';
import { DEFAULT_PROJECT_IDS } from '../../src/services/monitoring-service.js';

const allowed = new Set(DEFAULT_PROJECT_IDS);

const envelope = (dsn: unknown) =>
  `${JSON.stringify({ dsn })}\n{"type":"event"}\n{"message":"boom"}`;

test('an absent or empty body is refused before anything is parsed', () => {
  assert.equal(readEnvelopeTarget(undefined, allowed), 'EMPTY_ENVELOPE');
  assert.equal(readEnvelopeTarget('', allowed), 'EMPTY_ENVELOPE');
  assert.equal(readEnvelopeTarget({ dsn: 'https://k@host/5' }, allowed), 'EMPTY_ENVELOPE');
});

test('a header without a usable DSN is refused', () => {
  assert.equal(readEnvelopeTarget('not json\n{}', allowed), 'INVALID_ENVELOPE_HEADER');
  assert.equal(readEnvelopeTarget(envelope(undefined), allowed), 'INVALID_ENVELOPE_HEADER');
  assert.equal(readEnvelopeTarget(envelope(42), allowed), 'INVALID_ENVELOPE_HEADER');
  assert.equal(readEnvelopeTarget(envelope('not-a-url'), allowed), 'INVALID_ENVELOPE_HEADER');
  // A DSN with no public key cannot be authenticated upstream.
  assert.equal(readEnvelopeTarget(envelope('https://glitchtip.test/5'), allowed), 'INVALID_ENVELOPE_HEADER');
});

test('a project outside the allow list is refused', () => {
  assert.equal(readEnvelopeTarget(envelope('https://key@glitchtip.test/8'), allowed), 'UNKNOWN_SENTRY_PROJECT');
  assert.equal(readEnvelopeTarget(envelope('https://key@glitchtip.test/'), allowed), 'UNKNOWN_SENTRY_PROJECT');
});

test('an allowed project yields the destination and the envelope unchanged', () => {
  const body = envelope('https://public-key@glitchtip.test/6');

  assert.deepEqual(readEnvelopeTarget(body, allowed), {
    projectId: '6',
    sentryKey: 'public-key',
    envelope: body,
  });
});

test('every allowed GlitchTip project is accepted', () => {
  for (const projectId of DEFAULT_PROJECT_IDS) {
    const target = readEnvelopeTarget(envelope(`https://key@glitchtip.test/${projectId}`), allowed);
    assert.equal(typeof target === 'string' ? target : target.projectId, projectId);
  }
});
