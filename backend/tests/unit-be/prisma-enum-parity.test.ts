import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CLASS_SOURCES,
  CLASS_STATUSES,
  CLASS_VISIBILITIES,
  GETTING_BETTER_RULES,
} from '../../src/lib/class-enum-values.ts';
import {
  MODERATION_REPORT_REASONS,
  MODERATION_REPORT_STATUSES,
} from '../../src/lib/moderation-enum-values.ts';

/**
 * `repositories/prisma-enum-parity.ts` compares the tuples with the *generated* client, which
 * goes stale when someone edits the schema without regenerating. This reads the schema itself,
 * so drift is caught either way.
 */
const schema = readFileSync(new URL('../../prisma/schema.prisma', import.meta.url), 'utf8');

function schemaEnum(name: string): string[] {
  const block = new RegExp(`^enum ${name} \\{$([\\s\\S]*?)^\\}$`, 'm').exec(schema);
  assert.ok(block, `prisma/schema.prisma has no enum ${name}`);
  return block[1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^[a-z_]+$/.test(line));
}

const pairs: [string, readonly string[]][] = [
  ['ClassSource', CLASS_SOURCES],
  ['ClassStatus', CLASS_STATUSES],
  ['ClassVisibility', CLASS_VISIBILITIES],
  ['GettingBetterRule', GETTING_BETTER_RULES],
  ['ModerationReportReason', MODERATION_REPORT_REASONS],
  ['ModerationReportStatus', MODERATION_REPORT_STATUSES],
];

for (const [name, tuple] of pairs) {
  test(`${name} tuple names exactly the database enum`, () => {
    assert.deepEqual([...tuple].sort(), schemaEnum(name).sort());
  });
}
