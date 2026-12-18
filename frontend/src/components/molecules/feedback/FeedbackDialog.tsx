import MorkBorgModal, { ModalButton } from '@/components/molecules/modal/MorkBorgModal';
import { useFeedbackForm, type FeedbackContext, type FeedbackDialogKind } from '@/hooks/useFeedbackForm';
import { customStyles } from '@/theme/morkBorgTheme';
import { Alert, Box, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

export type { FeedbackContext, FeedbackDialogKind } from '@/hooks/useFeedbackForm';

type FeedbackDialogProps = {
  open: boolean;
  kind?: FeedbackDialogKind;
  error?: unknown;
  context?: FeedbackContext;
  title?: string;
  description?: string;
  promptLabel?: string;
  submitLabel?: string;
  skipLabel?: string;
  source?: string;
  onClose: () => void;
  onSubmitted?: (eventId: string) => void;
};

export default function FeedbackDialog({
  open,
  kind = 'feedback',
  error,
  context,
  title,
  description,
  promptLabel,
  submitLabel,
  skipLabel,
  source,
  onClose,
  onSubmitted,
}: FeedbackDialogProps) {
  const { t } = useTranslation();
  const { message, setMessage, isSending, sendFailed, handleSubmit } = useFeedbackForm({
    open,
    kind,
    error,
    context,
    source,
    onClose,
    onSubmitted,
  });

  const resolvedTitle =
    title ??
    (kind === 'error'
      ? t('feedback.errorTitle', 'Unexpected error occurred')
      : t('feedback.title', 'Send feedback'));

  const resolvedDescription =
    description ??
    (kind === 'error'
      ? t(
          'feedback.errorDescription',
          'Tell us what you were doing. We will attach the technical error details in the background.'
        )
      : t('feedback.description', 'Tell us what happened.'));

  return (
    <MorkBorgModal
      open={open}
      onClose={onClose}
      title={resolvedTitle}
      closeOnBackdrop={false}
      maxWidth="sm"
      actions={
        <Stack sx={customStyles.feedbackDialog.actions}>
          <ModalButton variant="secondary" onClick={onClose}>
            {skipLabel ?? t('feedback.skip', 'Skip')}
          </ModalButton>
          <ModalButton
            variant="primary"
            onClick={handleSubmit}
            disabled={message.trim().length === 0 || isSending}
          >
            {isSending
              ? t('feedback.sending', 'Sending...')
              : submitLabel ?? t('feedback.sendReport', 'Send report')}
          </ModalButton>
        </Stack>
      }
    >
      <Box sx={customStyles.feedbackDialog.body}>
        <Typography sx={customStyles.feedbackDialog.description}>
          {resolvedDescription}
        </Typography>
        {sendFailed && (
          <Alert severity="error" role="alert">
            {t(
              'feedback.sendFailed',
              'Your report was not sent. Check your connection and try again.'
            )}
          </Alert>
        )}
        <TextField
          label={promptLabel ?? t('feedback.prompt', 'What were you doing?')}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          multiline
          minRows={4}
          fullWidth
          autoFocus
          inputProps={{ maxLength: 2000, 'data-testid': 'feedback-message' }}
          sx={customStyles.feedbackDialog.field}
        />
      </Box>
    </MorkBorgModal>
  );
}
