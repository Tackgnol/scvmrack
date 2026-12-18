import { trackEvent } from '@/analytics/googleAnalytics';
import { useCallback } from 'react';

export function usePrintCharacter() {
    return useCallback(() => {
        trackEvent('print_character', { surface: 'print_page' });
        window.print();
    }, []);
}
