import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { STANDALONE_CREATION_SCOPE, type CreationScope } from '@/api/creationScope';
import { Seo } from '@/seo/Seo';
import { ForgeFlow } from '@/components/organisms/character-create/ForgeFlow';
import { useCharacter } from '@/CharacterContext/CharacterContext';
import type { CharacterResponse } from '@/hooks/models';
import { ObrForgeComplete } from './ObrForgeComplete';

function readCreationScope(search: string): CreationScope {
  const params = new URLSearchParams(search);
  const roomId = params.get('obrRoom')?.trim();
  const playerId = params.get('obrPlayer')?.trim();
  if (roomId && playerId) {
    return { kind: 'obr-room', roomId, playerId };
  }
  return STANDALONE_CREATION_SCOPE;
}
export function CharacterCreatePage() {
  const { t } = useTranslation();
  const { adoptCreatedCharacter } = useCharacter();
  const search = window.location.search;
  const scope = useMemo(() => readCreationScope(search), [search]);
  const [obrForged, setObrForged] = useState(false);
  const onCreated = (character: CharacterResponse) => {
    if (scope.kind === 'obr-room') {
      setObrForged(true);
      return;
    }
    adoptCreatedCharacter(character);
  };

  return (
    <>
      <Seo
        title={t('create.seoTitle', 'Forge a Scvm')}
        description="Pick a class, roll, re-roll, and create your MORK BORG character."
        path="/character/create"
        noIndex
      />

      {obrForged ? <ObrForgeComplete /> : <ForgeFlow
        onCreated={onCreated}
        scope={scope}
      />}
    </>
  );
}
