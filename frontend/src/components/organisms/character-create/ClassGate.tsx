import { Alert, Box, Button, ButtonBase, CircularProgress, Typography } from '@mui/material';
import { useCreationClasses } from '@/hooks/useCreationClasses';
import { useTranslation } from 'react-i18next';
import type { CreationScope } from '@/api/creationScope';
import type { StartChoice } from '@/hooks/useCharacterDraft';
import { classGateStyles as styles } from '@/theme/createStyles';
import d20Icon from '@/assets/D20.svg';

type ClassGateProps = {
  onPick: (choice: StartChoice) => void;
  busy: boolean;
  scope?: CreationScope;
  /** Override for tests; defaults to 10 seconds. */
  loadTimeoutMs?: number;
};

export function ClassGate({
  onPick,
  busy,
  scope,
  loadTimeoutMs,
}: ClassGateProps) {
  const { t, i18n } = useTranslation();
  const { list, loadFailed, isLoading, isPaused, reload } = useCreationClasses(i18n.language, scope, loadTimeoutMs);
  const classes = list?.classes ?? null;

  return (
    <Box sx={styles.root}>
      <Box component="section" sx={styles.intro}>
        <Typography component="span" sx={styles.kicker}>
          {t('create.classGateKicker', 'Character creation')}
        </Typography>
        <Typography component="h1" sx={styles.title}>
          {t('create.chooseClass', 'Choose your misery')}
        </Typography>
        <Typography sx={styles.hint}>
          {list && !list.classlessEnabled
            ? t('create.chooseClassHintNoClassless', 'Pick a class or let the dice decide.')
            : t('create.chooseClassHint', 'Pick a class, go classless, or let the dice decide.')}
        </Typography>
      </Box>

      {isPaused && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {t('create.classLoadOffline', "You're offline. Classes will load when you reconnect.")}
        </Alert>
      )}
      {loadFailed && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {t('create.classLoadError', 'Failed to load classes')}
          <Button
            color="inherit"
            size="small"
            onClick={reload}
            sx={{ ml: 1 }}
          >
            {t('common.retry', 'Retry')}
          </Button>
        </Alert>
      )}
      {isLoading && (
        <Box sx={styles.loading}>
          <CircularProgress color="inherit" />
        </Box>
      )}

      {classes && (
        <Box sx={styles.chooser}>
          <Box sx={styles.grid}>
            {classes.map((cls) => (
              <ButtonBase
                key={cls.id}
                data-testid={`class-gate-class-${cls.id}`}
                disabled={busy}
                onClick={() => onPick({ classId: cls.id })}
                sx={styles.card}
              >
                <Typography component="span" sx={styles.cardTitle}>{cls.name}</Typography>
                {cls.description && (
                  <Typography component="span" sx={styles.cardDescription}>
                    {cls.description}
                  </Typography>
                )}
              </ButtonBase>
            ))}
          </Box>
          <Box sx={styles.actions}>
            <ButtonBase
              data-testid="class-gate-random"
              disabled={busy}
              onClick={() => onPick({})}
              sx={{ ...styles.card, ...styles.specialCard, ...styles.random }}
            >
              <Box sx={styles.randomMark} data-testid="class-gate-random-mark" aria-hidden="true">
                <Box component="img" src={d20Icon} alt="" />
              </Box>
              <Typography component="span" sx={styles.specialTitle}>
                {t('create.randomClass', 'Random')}
              </Typography>
              <Typography component="span" sx={styles.specialDescription}>
                {t('create.randomClassHint', 'Let the dice choose the first wound.')}
              </Typography>
            </ButtonBase>
            {list?.classlessEnabled && (
              <ButtonBase
                data-testid="class-gate-classless"
                disabled={busy}
                onClick={() => onPick({ classless: true })}
                sx={{ ...styles.card, ...styles.specialCard, ...styles.special }}
              >
                <Typography component="span" sx={styles.specialTitle}>
                  {t('create.classless', 'Classless Scvm')}
                </Typography>
                <Typography component="span" sx={styles.specialDescription}>
                  {t('create.classlessHint', 'No class. No abilities. Just you and the dark.')}
                </Typography>
              </ButtonBase>
            )}
          </Box>
        </Box>
      )}
    </Box>
  );
}
