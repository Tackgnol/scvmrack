import prisma from '../lib/prisma.js';

/** Character ownership moves made when an anonymous account links to a real one. */
export const accountLinkRepository = {
  /** Moves every character owned by `fromUserId` to `toUserId`; returns the row count. */
  async transferCharacters(fromUserId: string, toUserId: string): Promise<number> {
    const moved = await prisma.character.updateMany({
      where: { userId: fromUserId },
      data: { userId: toUserId },
    });
    return moved.count;
  },
};
