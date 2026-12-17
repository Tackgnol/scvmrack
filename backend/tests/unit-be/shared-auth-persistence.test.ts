import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

const calls: { name: string; args: unknown }[] = [];

const record = (name: string) => async (args: unknown) => {
  calls.push({ name, args });
  return null;
};

const prismaMock = {
  character: {
    findFirst: record('character.findFirst'),
    update: record('character.update'),
  },
  claimCode: {
    create: record('claimCode.create'),
    findUnique: record('claimCode.findUnique'),
    delete: record('claimCode.delete'),
  },
};

mock.module('../../src/lib/prisma.js', { defaultExport: prismaMock });

const { claimDbRepository } = await import('../../src/repositories/shared-auth-persistence.js');

test('a claim character lookup stays scoped to the owner', async () => {
  calls.length = 0;

  await claimDbRepository.character.findUnique({
    where: { id: 'character-id', userId: 'owner-id' },
  });

  // findFirst, not findUnique: the id alone must not resolve another owner's
  // character into the claim flow.
  assert.deepEqual(calls, [
    {
      name: 'character.findFirst',
      args: { where: { id: 'character-id', userId: 'owner-id' } },
    },
  ]);
});

test('a claim character update is addressed by id alone', async () => {
  calls.length = 0;

  await claimDbRepository.character.update({
    where: { id: 'character-id' },
    data: { userId: 'new-owner-id' },
  });

  assert.deepEqual(calls, [
    {
      name: 'character.update',
      args: { where: { id: 'character-id' }, data: { userId: 'new-owner-id' } },
    },
  ]);
});

test('claim code reads and writes pass through unchanged', async () => {
  calls.length = 0;

  const row = {
    code: 'claim-code',
    payload_user_id: 'user-id',
    payload_source_user_id: 'source-user-id',
    payload_character_id: 'character-id',
    payload_signature: 'signature',
    payload_issued_at: new Date(0),
    expires_at: new Date(1),
  };

  await claimDbRepository.claimCode.create({ data: row });
  await claimDbRepository.claimCode.findUnique({ where: { code: 'claim-code' } });
  await claimDbRepository.claimCode.delete({ where: { code: 'claim-code' } });

  assert.deepEqual(calls, [
    { name: 'claimCode.create', args: { data: row } },
    { name: 'claimCode.findUnique', args: { where: { code: 'claim-code' } } },
    { name: 'claimCode.delete', args: { where: { code: 'claim-code' } } },
  ]);
});
