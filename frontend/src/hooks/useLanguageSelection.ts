import { trackEvent } from '@/analytics/googleAnalytics';
import { loadLanguage } from '@/i18n';
import { useTranslation } from 'react-i18next';

export function useLanguageSelection() {
  const { i18n } = useTranslation();
  // Use i18n.language (the *selected* locale, set synchronously by the detector /
  // changeLanguage) rather than resolvedLanguage, which transiently reports the
  // fallback while the pl bundle finishes loading and would mis-highlight the tab.
  const current = (i18n.language || 'en').split('-')[0];

  const select = (code: string) => {
    if (code === current) {
      return;
    }
    void (async () => {
      await loadLanguage(code);
      await i18n.changeLanguage(code);
      trackEvent('language_changed', { from: current, to: code });
    })();
  };

  return { current, select };
}
