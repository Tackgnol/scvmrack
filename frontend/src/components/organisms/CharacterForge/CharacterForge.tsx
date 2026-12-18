import type { CharacterForgeProps } from './CharacterForge.models';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Seo } from '@/seo/Seo';
import { ForgeFlow } from '@/components/organisms/character-create/ForgeFlow';
import { useCharacter } from '@/CharacterContext/CharacterContext';
import type { CharacterResponse } from '@/hooks/models';
import { ObrForgeComplete } from './ObrForgeComplete';

export function CharacterForge({ scope }: CharacterForgeProps) {
  const { t } = useTranslation();
  const { adoptCreatedCharacter } = useCharacter();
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
