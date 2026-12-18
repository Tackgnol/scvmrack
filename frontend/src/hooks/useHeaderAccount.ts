import { $api } from '@/api';
import { useAuth } from '@/hooks/useAuth';
import { useAccountLink } from '@/hooks/useAccountLink';

/** Invite routes defer account reads until the invite has established its session. */
export function useHeaderAccount(isJoinRoute: boolean) {
  const { isAuthenticated, signOut } = useAuth({
    fetchSession: !isJoinRoute,
  });
  const { data: countData } = $api.useQuery(
    'get',
    '/api/characters/count',
    {},
    { enabled: !isJoinRoute }
  );
  const { href: authButtonHref, onClick: handleAuthButtonClick } = useAccountLink(isAuthenticated);
  const handleLogout = () => {
    void signOut.mutateAsync();
  };

  return { isAuthenticated, authButtonHref, handleAuthButtonClick, handleLogout, scvmCount: countData?.total };
}
