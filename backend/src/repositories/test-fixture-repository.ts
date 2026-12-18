import prisma from '../lib/prisma.js';

/**
 * The only writes the `/test/*` fixture routes make. Kept apart from the production repositories
 * deliberately: renaming an account and handing a character to another user are things no code
 * path outside `ENABLE_TEST_ROUTES=1` should be able to reach, and a method on
 * `characterRepository` would be reachable from anywhere.
 */
export const testFixtureRepository = {
  /** Names a freshly signed-in anonymous account, which is what stops it being anonymous. */
  async nameUser(userId: string, fields: { name?: string; email?: string }): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { ...fields, isAnonymous: false },
    });
  },

  /** Hands a generated character to the test's user, renaming it when the test asked. */
  async assignCharacter(characterId: string, userId: string, name?: string): Promise<void> {
    await prisma.character.update({
      where: { id: characterId },
      data: { userId, ...(name ? { name: name.slice(0, 255) } : {}) },
    });
  },
};
