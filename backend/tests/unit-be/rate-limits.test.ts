import test from 'node:test';
import assert from 'node:assert/strict';
import { limitMax, rateLimitScale, reportLimit } from '../../src/http/rate-limits.js';

test('rate limit scale defaults to 1 and reads a positive multiplier', () => {
  assert.equal(rateLimitScale(undefined), 1);
  assert.equal(rateLimitScale(''), 1);
  assert.equal(rateLimitScale('1000'), 1000);
});

test('rate limit scale refuses values that would weaken or break limits silently', () => {
  for (const raw of ['0', '0.5', '-3', 'lots', 'NaN']) {
    assert.throws(() => rateLimitScale(raw), /RATE_LIMIT_SCALE/);
  }
});

test('limitMax and reportLimit preserve route limits with the active scale', () => {
  const activeScale = rateLimitScale();
  assert.equal(limitMax(20), Math.ceil(20 * activeScale));
  assert.deepEqual(reportLimit, {
    rateLimit: { max: Math.ceil(5 * activeScale), timeWindow: '1 hour' },
  });
});
