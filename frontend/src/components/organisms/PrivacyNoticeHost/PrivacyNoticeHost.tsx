import { lazy, Suspense } from 'react';
import { usePrivacyNoticeHost } from '@/hooks/usePrivacyNoticeHost';

const PrivacyNoticeDrawer = lazy(() =>
    import('@/components/organisms/PrivacyNoticeDrawer').then((m) => ({
        default: m.PrivacyNoticeDrawer,
    }))
);

export function PrivacyNoticeHost() {
    const loadReason = usePrivacyNoticeHost();
    if (!loadReason) {
        return null;
    }

    return (
        <Suspense fallback={null}>
            <PrivacyNoticeDrawer openOnMount={loadReason === 'request'} />
        </Suspense>
    );
}
