import { prismaAdapter, type ClaimDBAdapter } from '@tackgnol/rpgtools-shared-auth';
import prisma from '../lib/prisma.js';

/**
 * shared-auth owns its auth, session and claim tables and drives them through
 * Better Auth, so it takes the Prisma client itself rather than a repository.
 * Built here so the plugin composes the library without importing the client.
 */
export const sharedAuthDatabase = prismaAdapter(prisma, { provider: 'postgresql' });

/**
 * The rows shared-auth's claim flow reads and writes itself. Claim expiry,
 * one-use redemption and signature checks stay shared-auth's; the owner-scoped
 * `findFirst` keeps a character lookup from crossing accounts.
 */
export const claimDbRepository: ClaimDBAdapter = {
  character: {
    findUnique: async ({ where }) =>
      prisma.character.findFirst({
        where: { id: where.id, userId: where.userId },
      }),
    update: async ({ where, data }) =>
      prisma.character.update({
        where: { id: where.id },
        data,
      }),
  },
  claimCode: {
    create: (args) => prisma.claimCode.create(args),
    findUnique: (args) => prisma.claimCode.findUnique(args),
    delete: (args) => prisma.claimCode.delete(args),
  },
};
