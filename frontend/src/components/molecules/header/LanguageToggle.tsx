import { useLanguageSelection } from '@/hooks/useLanguageSelection';
import { morkBorgColors } from '@theme/morkBorgTheme';
import { styled } from '@mui/material';
import { useTranslation } from 'react-i18next';

// Locale codes double as the visible labels — a Union Jack inline SVG is a lot of
// paths for one of two flags, so a stamped two-letter segmented control reads cleaner
// and drops the external flagsapi.com image (CSP-safe, offline-safe, on-brand caps).
const LOCALES = [
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'pl', label: 'PL', name: 'Polski' },
] as const;

const Group = styled('div')({
  display: 'inline-flex',
  border: `1px solid ${morkBorgColors.yellow}`,
});

const Segment = styled('button', {
  shouldForwardProp: (prop) => prop !== 'active',
})<{ active: boolean }>(({ active }) => ({
  appearance: 'none',
  cursor: active ? 'default' : 'pointer',
  border: 'none',
  margin: 0,
  minWidth: 32,
  minHeight: 24,
  padding: '5px 8px',
  fontFamily: "'Antonio', sans-serif",
  fontWeight: 700,
  fontSize: '0.72rem',
  letterSpacing: '0.12em',
  lineHeight: 1,
  background: active ? morkBorgColors.yellow : 'transparent',
  color: active ? morkBorgColors.black : morkBorgColors.yellow,
  opacity: active ? 1 : 0.6,
  transition: 'background-color 150ms ease, color 150ms ease, opacity 150ms ease',
  '&:hover': {
    opacity: 1,
    color: active ? morkBorgColors.black : morkBorgColors.pink,
  },
  '&:focus-visible': {
    outline: `2px solid ${morkBorgColors.pink}`,
    outlineOffset: 2,
  },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
}));


export function LanguageToggle() {
  const { t } = useTranslation();
  const { current, select } = useLanguageSelection();

  return (
    <Group role="group" aria-label={t('nav.language', 'Language')}>
      {LOCALES.map(({ code, label, name }) => {
        const active = current === code;
        return (
          <Segment
            key={code}
            type="button"
            active={active}
            aria-pressed={active}
            aria-label={name}
            data-testid={`language-${code}`}
            onClick={() => select(code)}
          >
            {label}
          </Segment>
        );
      })}
    </Group>
  );
}
