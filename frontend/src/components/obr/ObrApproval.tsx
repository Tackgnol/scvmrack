import { useObrApproval } from "@/hooks/useObrApproval";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { obrApprovalSchema } from "./ObrApproval.schemas";
import type { ObrApprovalFields } from "./ObrApproval.models";
import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

export function ObrApproval({ handoffId }: { handoffId: string | null }) {
  const { t } = useTranslation();
  const { busy, finished, failure, approval, approve, cancel } =
    useObrApproval(handoffId);
  const { register, handleSubmit, formState } = useForm<ObrApprovalFields>({
    resolver: zodResolver(obrApprovalSchema),
    mode: "onChange",
    defaultValues: { code: "" },
  });
  return (
    <Stack
      component="form"
      onSubmit={handleSubmit(({ code }) => approve(code))}
      spacing={2}
      maxWidth={440}
    >
      <Typography variant="h4" component="h1">
        {t("obr.auth.heading")}
      </Typography>
      {failure && <Alert severity="error">{failure}</Alert>}
      {finished ? (
        <Typography role="status">{t("obr.auth.approved")}</Typography>
      ) : (
        approval && (
          <>
            <Typography>{approval.user.name}</Typography>
            <Typography>{approval.user.email}</Typography>
            <Typography>
              {t("obr.auth.destination", {
                destination: approval.destination,
              })}
            </Typography>
            <Typography>{t("obr.auth.warning")}</Typography>
            <TextField
              label={t("obr.auth.code")}
              {...register("code")}
              autoComplete="off"
            />
            <Button
              variant="contained"
              type="submit"
              disabled={busy || !formState.isValid}
            >
              {t("obr.auth.approve")}
            </Button>
            <Button onClick={() => void cancel()} disabled={busy}>
              {t("obr.auth.cancel")}
            </Button>
          </>
        )
      )}
    </Stack>
  );
}
