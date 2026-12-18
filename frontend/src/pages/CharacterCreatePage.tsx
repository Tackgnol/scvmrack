import { CharacterForge } from '@/components/organisms/CharacterForge/CharacterForge';
import { useMemo } from 'react';
import type { CreationScope } from '@/api/creationScope';

function readCreationScope(search: string): CreationScope {
  const params = new URLSearchParams(search);
  const roomId = params.get('obrRoom')?.trim();
  const playerId = params.get('obrPlayer')?.trim();
  if (roomId && playerId) {
    return { kind: 'obr-room', roomId, playerId };
  }
  return { kind: 'standalone' };
}

export function CharacterCreatePage() {
  const search = window.location.search;
  const scope = useMemo(() => readCreationScope(search), [search]);
  return <CharacterForge key={search} scope={scope} />;
}
