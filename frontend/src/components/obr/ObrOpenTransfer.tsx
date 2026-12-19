import { useObrOpen } from "@/hooks/useObrOpen";
import { Alert, Button, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

export function ObrOpenTransfer({
  canOpen,
  onOpened,
}: {
  canOpen: boolean;
  onOpened: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const {
    failure,
    switching,
    unverified,
    incomingUser,
    switchAccount,
    cancel,
    retrySignOut,
  } = useObrOpen(canOpen, onOpened);
  return (
    <Stack spacing={2}>
      {failure ? (
        <>
          <Alert severity="error">{t("obr.auth.transferUnavailable")}</Alert>
          {unverified && (
            <Button disabled={switching} onClick={retrySignOut}>
              {t("obr.auth.retrySignOut")}
            </Button>
          )}
        </>
      ) : incomingUser ? (
        <>
          <Typography>
            {t("obr.auth.switchAccount", { name: incomingUser.name })}
          </Typography>
          <Button
            variant="contained"
            disabled={switching}
            onClick={() => void switchAccount()}
          >
            {t("obr.auth.continueAccount", { name: incomingUser.name })}
          </Button>
          <Button disabled={switching} onClick={cancel}>
            {t("obr.auth.cancel")}
          </Button>
        </>
      ) : (
        <Typography role="status">{t("obr.auth.opening")}</Typography>
      )}
    </Stack>
  );
}
