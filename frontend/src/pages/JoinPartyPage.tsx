import { useCallback, useSyncExternalStore } from 'react';
import { Alert } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { JoinPartyView } from '@/components/organisms/party/JoinPartyView';
import { appHistory } from '@/router/history';
import { getJoinToken } from '@/utils/joinToken';

const subscribeToHistory = (onStoreChange: () => void): (() => void) =>
  appHistory.subscribe(() => onStoreChange());

const getPathnameSnapshot = () => appHistory.location?.pathname ?? '/';

export function JoinPartyPage() {
  const { t } = useTranslation();
  const pathname = useSyncExternalStore(
    subscribeToHistory,
    getPathnameSnapshot,
    getPathnameSnapshot,
  );
  const token = getJoinToken(pathname);

  const handleJoined = useCallback((redirectPath: string) => {
    void appHistory.push(redirectPath).then(() => appHistory.flush());
  }, []);

  const handleGoToSheet = useCallback((partyId: string, characterId: string) => {
    void appHistory
      .push(`/party/${partyId}/character/${characterId}`)
      .then(() => appHistory.flush());
  }, []);

  if (!token) {
    return (
      <Alert severity="error" sx={{ my: 2 }}>
        {t('party.invalidInvite', 'This invite link is no longer valid.')}
      </Alert>
    );
  }

  return (
    <JoinPartyView
      token={token}
      forgePath={`/join/${token}/forge`}
      onJoined={handleJoined}
      onGoToSheet={handleGoToSheet}
    />
  );
}
