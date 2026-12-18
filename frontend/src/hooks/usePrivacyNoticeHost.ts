import { useEffect, useState } from 'react';
import { getPrivacySettings } from '@/privacy/privacySettings';
import { subscribeOpenPrivacyDrawer } from '@/privacy/privacyDrawerBus';

export function usePrivacyNoticeHost() {
    const [loadReason, setLoadReason] = useState<'initial' | 'request' | null>(() =>
        getPrivacySettings().acknowledged ? null : 'initial'
    );

    useEffect(() => {
        return subscribeOpenPrivacyDrawer(() => setLoadReason('request'));
    }, []);

    return loadReason;
}
