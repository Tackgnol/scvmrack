import { useJoinSession } from '@/hooks/useJoinSession';
import type { JoinForgeProps } from './JoinForge.models';
import { ForgeFlow } from '@/components/organisms/character-create/ForgeFlow';
import { Seo } from '@/seo/Seo';
import { partyColors, partyFonts } from '@/theme/partyTokens';
import { Alert, Box, Button, CircularProgress, styled } from '@mui/material';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

const Center = styled(Box)({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 16,
  paddingTop: 48,
  paddingBottom: 48,
  textAlign: 'center',
});

const Status = styled(Box)({
  fontFamily: partyFonts.label,
  color: partyColors.black,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  fontSize: '0.7rem',
});

const RetryButton = styled(Button)({
  backgroundColor: partyColors.pink,
  color: partyColors.black,
  border: `2px solid ${partyColors.yellow}`,
  borderRadius: 0,
  fontFamily: partyFonts.label,
  letterSpacing: '0.1em',
  textTransform: 'uppercase',
  minHeight: 44,
  '&:hover': { backgroundColor: partyColors.yellow },
});

// "Forge a scvm and join this warband." A dedicated, single-purpose route: it
// first guarantees a session, then renders the forge UI scoped to the party's
// Party Class Pool. Confirming creates the scvm inside the party in one server
// transaction, so all that's left is to navigate to its party sheet.
export function JoinForge({ pathname, token, onCreated, onBack }: JoinForgeProps) {
  const { t } = useTranslation();
  const scope = useMemo(() => {
    if (!token) {
      return null;
    }
    return { kind: 'party-invite' as const, inviteToken: token };
  }, [token]);

  const { sessionReady, sessionError } = useJoinSession();

  if (scope === null) {
    return (
      <Alert severity="error" sx={{ my: 2 }}>
        {t('party.invalidInvite', 'This invite link is no longer valid.')}
      </Alert>
    );
  }

  return (
    <>
      <Seo title="Forge and join" description="Forge a scvm and join a party." path={pathname} noIndex />

      {!sessionReady && !sessionError && (
        <Center>
          <CircularProgress sx={{ color: partyColors.pink }} />
          <Status>{t('party.preparingSession', 'Preparing your session…')}</Status>
        </Center>
      )}

      {sessionError && (
        <Center>
          <Alert severity="error">{sessionError}</Alert>
          <RetryButton onClick={() => onBack(scope.inviteToken)}>
            {t('actions.back', 'Back')}
          </RetryButton>
        </Center>
      )}

      {sessionReady && <ForgeFlow onCreated={onCreated} scope={scope} />}
    </>
  );
}
