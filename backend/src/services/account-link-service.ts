import { accountLinkRepository } from '../repositories/account-link-repository.js';

type LinkedAccount = { user: { id: string } };

/**
 * shared-auth calls this as `onLinkAccount` and expects `Promise<void>`, with a
 * throw propagating into the sign-in flow — so this service returns no
 * `ServiceResult`: there is no controller to translate one into a response.
 */
export async function linkAnonymousAccount(input: {
  anonymousUser: LinkedAccount;
  newUser: LinkedAccount;
}): Promise<void> {
  const anonymousUserId = input.anonymousUser.user.id;
  const linkedUserId = input.newUser.user.id;
  const alreadyTheSameAccount = anonymousUserId === linkedUserId;
  if (alreadyTheSameAccount) {
    return;
  }
  await accountLinkRepository.transferCharacters(anonymousUserId, linkedUserId);
}
