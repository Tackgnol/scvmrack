import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import type { LegalChangeNotice } from '@/legal/legalNotices';
import { wasDismissed, recordDismissal } from '@/preferences/legalNotice';

export function useLegalNotice(notice: LegalChangeNotice) {
  const { user, isAuthenticated } = useAuth({ bootstrapAnonymous: false });
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const key = `scvmrack-legal-notice:${user?.id}:${notice.kind}:${notice.date}`;
  const visible = isAuthenticated && !!user?.id && dismissedKey !== key && !wasDismissed(key);
  const dismiss = () => {
    recordDismissal(key);
    setDismissedKey(key);
  };
  return { visible, dismiss };
}
