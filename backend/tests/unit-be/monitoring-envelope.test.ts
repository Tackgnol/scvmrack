import assert from 'node:assert/strict';
import test from 'node:test';

import { readEnvelopeTarget } from '../../src/lib/monitoring-envelope.js';

const envelope = (dsn: unknown) =>
  `${JSON.stringify({ dsn })}\n{"type":"event"}\n{"message":"boom"}`;

test('an absent or empty body is refused before anything is parsed', () => {
  assert.equal(readEnvelopeTarget(undefined), 'EMPTY_ENVELOPE');
  assert.equal(readEnvelopeTarget(''), 'EMPTY_ENVELOPE');
  assert.equal(readEnvelopeTarget({ dsn: 'https://k@host/5' }), 'EMPTY_ENVELOPE');
});

test('a header without a usable DSN is refused', () => {
  assert.equal(readEnvelopeTarget('not json\n{}'), 'INVALID_ENVELOPE_HEADER');
  assert.equal(readEnvelopeTarget(envelope(undefined)), 'INVALID_ENVELOPE_HEADER');
  assert.equal(readEnvelopeTarget(envelope(42)), 'INVALID_ENVELOPE_HEADER');
  assert.equal(readEnvelopeTarget(envelope('not-a-url')), 'INVALID_ENVELOPE_HEADER');
  // A DSN with no public key cannot be authenticated upstream.
  assert.equal(readEnvelopeTarget(envelope('https://glitchtip.test/5')), 'INVALID_ENVELOPE_HEADER');
});

test('a project outside the allow list is refused', () => {
  assert.equal(readEnvelopeTarget(envelope('https://key@glitchtip.test/8')), 'UNKNOWN_SENTRY_PROJECT');
  assert.equal(readEnvelopeTarget(envelope('https://key@glitchtip.test/')), 'UNKNOWN_SENTRY_PROJECT');
});

test('an allowed project yields the destination and the envelope unchanged', () => {
  const body = envelope('https://public-key@glitchtip.test/6');

  assert.deepEqual(readEnvelopeTarget(body), {
    projectId: '6',
    sentryKey: 'public-key',
    envelope: body,
  });
});

test('every allowed GlitchTip project is accepted', () => {
  for (const projectId of ['5', '6', '7']) {
    const target = readEnvelopeTarget(envelope(`https://key@glitchtip.test/${projectId}`));
    assert.equal(typeof target === 'string' ? target : target.projectId, projectId);
  }
});
