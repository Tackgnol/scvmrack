import { CharacterSheetSkeleton } from '@/components/molecules/character/CharacterSheetSkeleton';
import { usePartyCharacterMembership } from '@/features/party/usePartyCharacterMembership';
import { getUserFacingApiErrorMessage } from '@/utils/errorUtils';
import { Alert, Box, Button, styled } from '@mui/material';
import { type ReactNode, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const ErrorWrap = styled(Box)({
  paddingTop: 16,
  paddingBottom: 16,
});

export type PartyCharacterGateProps = {
  partyId: string;
  characterId: string;
  onMembershipLost: (characterId: string) => void;
  children: ReactNode;
};

export function PartyCharacterGate({
  partyId,
  characterId,
  onMembershipLost,
  children,
}: PartyCharacterGateProps) {
  const { t } = useTranslation();
  const membership = usePartyCharacterMembership(partyId, characterId);

  useEffect(() => {
    if (membership.status !== 'left') {
      return;
    }
    onMembershipLost(characterId);
  }, [membership.status, characterId, onMembershipLost]);

  if (membership.status === 'loading' || membership.status === 'left') {
    return <CharacterSheetSkeleton />;
  }

  if (membership.status === 'error') {
    return (
      <ErrorWrap>
        <Alert
          severity="error"
          data-testid="party-character-error"
          action={
            <Button color="inherit" size="small" onClick={membership.retry}>
              {t('actions.retry', 'Retry')}
            </Button>
          }
        >
          {getUserFacingApiErrorMessage(membership.error, t, 'Failed to load party')}
        </Alert>
      </ErrorWrap>
    );
  }

  return <>{children}</>;
}
