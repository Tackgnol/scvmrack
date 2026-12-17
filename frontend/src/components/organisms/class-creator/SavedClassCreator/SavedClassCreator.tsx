import type { StoredClassDraft } from "@/api/classes";
import { useSavedClass, useDraftForClass } from "@/features/classes/useClassCreatorVisit";
import { useDiscardClassDraft } from "@/features/classes/useDiscardClassDraft";
import { CardAction } from "@/theme/gmCardAction.styles";
import { CenterRow, Spinner } from "@/theme/gmLoading.styles";
import { getUserFacingApiErrorMessage } from "@/utils/errorUtils";
import { Alert, Button, Stack } from "@mui/material";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ClassCreator } from "../ClassCreator/ClassCreator";
import type { SavedClassCreatorProps } from "./SavedClassCreator.models";

/**
 * Loads one of the GM's classes, then opens it in the creator. An archived or taken-down
 * class can't be edited, and unsaved changes from an earlier visit wait for the GM to
 * resume or discard them.
 */
export function SavedClassCreator({ classId, onSaved }: SavedClassCreatorProps) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<StoredClassDraft | "ask" | "saved">("ask");
  const classQuery = useSavedClass(classId);
  const draftsQuery = useDraftForClass(classId);
  const discard = useDiscardClassDraft();

  if (discard.refreshFailed) {
    return (
      <Alert severity="warning" action={
        <Stack direction="row">
          <Button color="inherit" disabled={discard.isPending} onClick={discard.dismiss}>
            {t("common.close")}
          </Button>
          <Button color="inherit" disabled={discard.isPending} onClick={discard.retryRefresh}>
            {t("classes.refreshDrafts")}
          </Button>
        </Stack>
      }>
        {t("classes.draftRefreshFailed")}
      </Alert>
    );
  }
  if (classQuery.isLoadingError) {
    return (
      <Alert severity="error">
        {getUserFacingApiErrorMessage(classQuery.error, t, "This class wouldn't load.")}
      </Alert>
    );
  }
  if (!classQuery.data || draftsQuery.isLoading || discard.isPending) {
    return (
      <CenterRow>
        <Spinner />
      </CenterRow>
    );
  }
  const savedClass = classQuery.data;
  const savedDraft = draftsQuery.data;
  const discardDraft = (id: number) => {
    // The mutation error is shown inline, leaving the choice open for another attempt.
    void discard.discard(id, () => setChoice("saved")).catch(() => undefined);
  };

  if (savedClass.takenDownAt || savedClass.status === "archived") {
    return (
      <Stack spacing={2}>
        <Alert severity="warning">
          {savedClass.takenDownAt
            ? t(
                "creator.takenDownLocked",
                "This class was taken down by moderation and can't be changed. You can appeal from My classes.",
              )
            : t("creator.archivedLocked", "This class is archived. Restore it on My classes before changing it.")}
          {discard.error && ` ${t("creator.discardFailed", "The changes weren't discarded. Try again.")}`}
          {savedClass.takedownReason && (
            <>
              {" "}
              <strong>{t("creator.takedownReason", "Reason:")}</strong> {savedClass.takedownReason}{" "}
              <Link to="/terms" hash="moderation">
                {t("classes.moderationTerms", "How moderation works")}
              </Link>
            </>
          )}
        </Alert>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <CardAction component={Link} to="/gm/classes">
            {t("creator.backToClasses", "Back to My classes")}
          </CardAction>
          {savedDraft && (
            <Button color="inherit" onClick={() => discardDraft(savedDraft.id)}>
              {t("creator.discardDraft", "Discard unsaved changes")}
            </Button>
          )}
        </Stack>
      </Stack>
    );
  }

  if (savedDraft && choice === "ask") {
    return (
      <Alert
        severity="info"
        action={
          <Stack direction="row" spacing={1}>
            <Button color="inherit" size="small" onClick={() => setChoice(savedDraft)}>
              {t("creator.resumeDraft", "Resume")}
            </Button>
            <Button color="inherit" size="small" onClick={() => discardDraft(savedDraft.id)}>
              {t("creator.discardDraftShort", "Discard")}
            </Button>
          </Stack>
        }
      >
        {t("creator.unsavedChanges", "Unsaved changes from {{date}}. Resume or discard?", {
          date: new Date(savedDraft.updatedAt).toLocaleDateString(),
        })}
        {discard.error && ` ${getUserFacingApiErrorMessage(discard.error, t, t("creator.discardFailed", "The changes weren't discarded. Try again."))}`}
      </Alert>
    );
  }

  const resumed = typeof choice === "string" ? null : choice;
  return (
    <ClassCreator
      key={`${savedClass.id}:${resumed?.id ?? "saved"}`}
      classId={savedClass.id}
      onSaved={onSaved}
      initialDraft={savedClass.draft}
      initialDraftRecord={resumed}
      versionInfo={{ version: savedClass.version, playingCount: savedClass.playingCount }}
    />
  );
}
