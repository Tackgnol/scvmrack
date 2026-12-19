import { setAnalyticsEnabled } from '@/analytics/googleAnalytics';
import {
    getPrivacySettings,
    isAnalyticsAllowed,
    savePrivacySettings,
    type PrivacySettings,
} from '@/privacy/privacySettings';
import { subscribeOpenPrivacyDrawer } from '@/privacy/privacyDrawerBus';
import { notifyPrivacyConsentChanged } from '@/privacy/privacyConsent';
import { useEffect, useState } from 'react';

export function usePrivacyNotice(openOnMount: boolean) {
    const [savedSettings, setSavedSettings] = useState<PrivacySettings>(() => getPrivacySettings());
    const [analyticsEnabled, setAnalyticsEnabledPreference] = useState<boolean>(
        savedSettings.analyticsEnabled
    );
    const [open, setOpen] = useState<boolean>(() => openOnMount || !savedSettings.acknowledged);

    const isFirstNotice = !savedSettings.acknowledged;

    const closeDrawer = () => {
        if (isFirstNotice) {
            return;
        }

        setOpen(false);
    };

    useEffect(() => {
        return subscribeOpenPrivacyDrawer(() => {
            const current = getPrivacySettings();
            setSavedSettings(current);
            setAnalyticsEnabledPreference(current.analyticsEnabled);
            setOpen(true);
        });
    }, []);

    const savePreferences = () => {
        const nextSettings: PrivacySettings = {
            acknowledged: true,
            analyticsEnabled,
        };

        savePrivacySettings(nextSettings);
        setSavedSettings(nextSettings);
        setAnalyticsEnabled(isAnalyticsAllowed(nextSettings));
        // Let gated first-run flows (guest character creation) react to the
        // acknowledgement immediately rather than on the next reload.
        notifyPrivacyConsentChanged();
        setOpen(false);
    };

    return { open, isFirstNotice, analyticsEnabled, setAnalyticsEnabledPreference, closeDrawer, savePreferences };
}
