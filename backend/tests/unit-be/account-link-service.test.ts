import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

type UpdateManyArgs = {
  where: { userId: string };
  data: { userId: string };
};

const updateManyCalls: UpdateManyArgs[] = [];
let updateManyOutcome: { count: number } | Error = { count: 2 };

const prismaMock = {
  character: {
    updateMany: async (args: UpdateManyArgs) => {
      updateManyCalls.push(args);
      if (updateManyOutcome instanceof Error) {
        throw updateManyOutcome;
      }
      return updateManyOutcome;
    },
  },
};

mock.module('../../src/lib/prisma.js', { defaultExport: prismaMock });

const { linkAnonymousAccount } = await import('../../src/services/account-link-service.js');

function reset(outcome: { count: number } | Error = { count: 2 }) {
  updateManyCalls.length = 0;
  updateManyOutcome = outcome;
}

const link = (anonymousId: string, newId: string) =>
  linkAnonymousAccount({
    anonymousUser: { user: { id: anonymousId } },
    newUser: { user: { id: newId } },
  });

test('a link moves only the characters owned by the linking anonymous user', async () => {
  reset();

  await link('anonymous-user-id', 'linked-user-id');

  assert.deepEqual(updateManyCalls, [
    { where: { userId: 'anonymous-user-id' }, data: { userId: 'linked-user-id' } },
  ]);
});

test('linking the same pair again stays scoped to that anonymous user', async () => {
  reset();

  await link('anonymous-user-id', 'linked-user-id');
  reset({ count: 0 });
  await link('anonymous-user-id', 'linked-user-id');

  // The second pass finds nothing left to move and never widens the filter, so
  // an unrelated owner's characters cannot be caught by a repeated link.
  assert.deepEqual(updateManyCalls, [
    { where: { userId: 'anonymous-user-id' }, data: { userId: 'linked-user-id' } },
  ]);
});

test('a link reported for one account touches no rows', async () => {
  reset();

  await link('same-user-id', 'same-user-id');

  assert.deepEqual(updateManyCalls, []);
});

test('a failed transfer propagates so the sign-in flow can report it', async () => {
  reset(new Error('transfer failed'));

  await assert.rejects(() => link('anonymous-user-id', 'linked-user-id'), /transfer failed/);
});
