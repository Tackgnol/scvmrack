import { Paper, Typography, useMediaQuery } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { customStyles } from '@/theme/morkBorgTheme';
import AnimatedNumber from '@components/atoms/AnimatedNumber';
import SummaryStatButton from '@components/atoms/SummaryStatButton/SummaryStatButton';
import type { SummaryBarProps } from './SummaryBar.models';
import { useValuePulse } from '@/hooks/useValuePulse';

export default function SummaryBar({ summaryMetrics, activeDetail, onPinToggle }: SummaryBarProps) {
  const { t } = useTranslation();
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const dodgeReacting = useValuePulse(summaryMetrics.toDodge, false, 280);
  const meleeReacting = useValuePulse(summaryMetrics.toHitMelee, false, 280);
  const rangedReacting = useValuePulse(summaryMetrics.toHitRanged, false, 280);
  const encumbranceReacting = useValuePulse(
    `${summaryMetrics.encumbrance}/${summaryMetrics.maxEncumbrance}`,
    false,
    280,
  );

  const combatStats = [
    { detail: 'dodge', label: t('stats.toDodge'), value: summaryMetrics.toDodge, reacting: dodgeReacting },
    { detail: 'melee', label: t('stats.toHitMelee'), value: summaryMetrics.toHitMelee, reacting: meleeReacting },
    { detail: 'ranged', label: t('stats.toHitRanged'), value: summaryMetrics.toHitRanged, reacting: rangedReacting },
  ] as const;

  return (
    <Paper sx={customStyles.summaryBarPaper}>
      {combatStats.map((stat) => (
        <SummaryStatButton
          key={stat.detail}
          label={stat.label}
          isActive={activeDetail === stat.detail}
          reacting={stat.reacting}
          prefersReducedMotion={prefersReducedMotion}
          onPinToggle={(element) => onPinToggle(stat.detail, element)}
        >
          <Typography variant="h3" color="primary">
            <AnimatedNumber
              value={stat.value}
              cacheKey={`${summaryMetrics.characterKey}:summary:${stat.detail}`}
              durationMs={340}
            />
          </Typography>
        </SummaryStatButton>
      ))}

      <SummaryStatButton
        label={t('stats.encumbrance')}
        isActive={activeDetail === 'encumbrance'}
        reacting={encumbranceReacting}
        prefersReducedMotion={prefersReducedMotion}
        onPinToggle={(element) =>
          onPinToggle('encumbrance', element)
        }
      >
        <Typography variant="h3" color="primary">
          <AnimatedNumber
            value={summaryMetrics.encumbrance}
            cacheKey={`${summaryMetrics.characterKey}:summary:encumbrance`}
            durationMs={320}
          />
          {' / '}
          <AnimatedNumber
            value={summaryMetrics.maxEncumbrance}
            cacheKey={`${summaryMetrics.characterKey}:summary:max-encumbrance`}
            durationMs={320}
          />
        </Typography>
      </SummaryStatButton>
    </Paper>
  );
}
