import { CardAction } from "@/theme/gmCardAction.styles";
import { partyFonts } from "@/theme/partyTokens";
import { useCreationBan } from "@/features/moderation/useClassModeration";
import { getUserFacingApiErrorMessage } from "@/utils/errorUtils";
import { Alert, Box, Button, Paper, Stack, TextField, Typography } from "@mui/material";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

/** Looks up one GM's creation restriction and records ban decisions. */
export function CreationBanPanel() {
  const { t } = useTranslation();
  const [inputUserId, setInputUserId] = useState("");
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const { lookup, decision } = useCreationBan(userId);
  const pending = decision.isPending;

  const submitLookup = (event: FormEvent) => {
    event.preventDefault();
    decision.reset();
    setReason("");
    setUserId(inputUserId.trim());
  };

  return (
    <Paper component="section" elevation={0} sx={{ p: 2, border: "2px solid", borderColor: "text.primary" }}>
      <Stack spacing={2}>
        <Typography component="h2" variant="h5" sx={{ fontFamily: partyFonts.headline, letterSpacing: "0.04em", textTransform: "uppercase" }}>{t("moderation.creationBans", "Class creation bans")}</Typography>
        <Stack component="form" onSubmit={submitLookup} direction={{ xs: "column", sm: "row" }} spacing={1}>
          <TextField label={t("moderation.gmUserId", "GM user ID")} disabled={pending} value={inputUserId} onChange={(event) => setInputUserId(event.target.value)} required fullWidth />
          <CardAction type="submit" disabled={pending} sx={{ whiteSpace: "nowrap", flexShrink: 0 }}>{t("moderation.lookUp", "Look up")}</CardAction>
        </Stack>
        {lookup.isLoading && <Typography>{t("actions.loading", "Loading...")}</Typography>}
        {lookup.error && <Alert severity="error">{getUserFacingApiErrorMessage(lookup.error, t, "Could not load this GM.")}</Alert>}
        {lookup.data && (
          <Stack spacing={1.5}>
            <Typography sx={{ overflowWrap: "anywhere" }}>{t("moderation.gmUserId", "GM user ID")}: {lookup.data.userId}</Typography>
            <Alert severity={lookup.data.active ? "warning" : "success"}>
              {lookup.data.active
                ? t("moderation.creationBanActive", "Creation banned")
                : t("moderation.creationBanInactive", "Creation allowed")}
              {lookup.data.active && <> · {lookup.data.active.reason}</>}
            </Alert>
            <TextField label={t("moderation.decisionReason", "Decision reason")} disabled={pending} value={reason} onChange={(event) => setReason(event.target.value)} multiline minRows={2} inputProps={{ maxLength: 4000 }} required />
            <Button
              variant="contained"
              color={lookup.data.active ? "success" : "error"}
              disabled={pending || !reason.trim()}
              onClick={() => decision.mutate(
                { id: userId, active: !lookup.data.active, reason: reason.trim() },
                { onSuccess: () => setReason("") },
              )}
            >
              {lookup.data.active ? t("moderation.liftCreationBan", "Lift creation ban") : t("moderation.banCreation", "Ban class creation")}
            </Button>
            {decision.error && (
              <Alert severity="error">{getUserFacingApiErrorMessage(decision.error, t, "Could not save the ban decision.")}</Alert>
            )}
            <Typography component="h3" variant="h6">{t("moderation.creationBanHistory", "Ban history")}</Typography>
            {lookup.data.history.length === 0 && <Typography>{t("moderation.noBanHistory", "No ban decisions yet.")}</Typography>}
            {lookup.data.history.length > 0 && (
              <Box component="ul" sx={{ pl: 2, m: 0 }}>
                {lookup.data.history.map((entry) => (
                  <Box component="li" key={entry.id} sx={{ mb: 1 }}>
                    <Typography>{t(entry.action === "class_creation_banned" ? "moderation.banCreation" : "moderation.liftCreationBan")} · {new Date(entry.date).toLocaleString()}</Typography>
                    <Typography>{t("moderation.byActor", "By {{actor}}", { actor: entry.actorUserId ?? "—" })}</Typography>
                    <Typography sx={{ whiteSpace: "pre-wrap" }}>{entry.reason ?? "—"}</Typography>
                  </Box>
                ))}
              </Box>
            )}
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}
