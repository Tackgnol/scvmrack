import { getApiLocale } from "@/hooks/utils";
import { Alert, Box, Button, Typography } from '@mui/material';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useLegalNotice } from '@/hooks/useLegalNotice';
import type { LegalChangeBannerProps } from './LegalChangeBanner.models';

/** Shows a significant legal change once per signed-in user, browser, and notice date. */
export function LegalChangeBanner({ notice }: LegalChangeBannerProps) {
  const { visible, dismiss } = useLegalNotice(notice);
  const { t, i18n } = useTranslation();
  if (!visible) {
    return null;
  }

  const locale = getApiLocale(i18n.language);
  const formatDate = (date: string) => new Intl.DateTimeFormat(locale === 'pl' ? 'pl-PL' : 'en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
  const path = notice.kind === 'terms' ? '/terms' : '/privacy';

  return (
    <Alert severity="info" role="status" sx={{ mb: 2 }}>
      <Box>
        <Typography component="strong" sx={{ display: 'block', fontWeight: 700 }}>
          {t(`legalNotice.${notice.kind}Changed`, { date: formatDate(notice.date) })}
        </Typography>
        <Typography component="span">{notice.summary[locale]}</Typography>
        <Typography component="span" sx={{ display: 'block' }}>
          {t('legalNotice.effective', { date: formatDate(notice.effectiveDate) })}
        </Typography>
        <Button component={Link} to={path} size="small">{t('legalNotice.read')}</Button>
        <Button onClick={dismiss} size="small">{t('legalNotice.dismiss')}</Button>
      </Box>
    </Alert>
  );
}
