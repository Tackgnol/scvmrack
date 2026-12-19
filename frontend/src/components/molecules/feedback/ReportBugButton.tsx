import { useErrorFeedback } from './ErrorFeedbackProvider';
import { useTranslation } from 'react-i18next';
import { customStyles } from '@/theme/morkBorgTheme';
import { Button } from '@mui/material';

export function ReportBugButton() {
    const { t } = useTranslation();
    const { showBugReport } = useErrorFeedback();

    const handleReportBug = () => {
        showBugReport({
            source: 'faq_bug_report',
            route: '/faq',
        });
    };

    return (
        <Button
            type="button"
            variant="contained"
            onClick={handleReportBug}
            sx={customStyles.faqPage.reportBugButton}
        >
            {t('faq.bugReport.reportAction', 'Open bug report')}
        </Button>
    );
}
