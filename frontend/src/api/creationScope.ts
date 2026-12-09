/** What the client asks to forge into, before the server resolves a destination. */
export type CreationScope =
  | { kind: 'standalone' }
  | { kind: 'party-invite'; inviteToken: string }
  | { kind: 'obr-room'; roomId: string; playerId?: string };

export const STANDALONE_CREATION_SCOPE = { kind: 'standalone' } as const;

export function creationScopeId(scope: CreationScope): string | undefined {
  switch (scope.kind) {
    case 'standalone':
      return undefined;
    case 'party-invite':
      return scope.inviteToken;
    case 'obr-room':
      return scope.roomId;
  }
}
