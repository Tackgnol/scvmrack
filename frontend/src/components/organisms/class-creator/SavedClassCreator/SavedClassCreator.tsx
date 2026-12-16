import type { StoredClassDraft } from "@/api/classes";
import { useSavedClass, useClassDrafts } from "@/features/classes/useClassCreatorVisit";
import { useDiscardClassDraft } from "@/features/classes/useDiscardClassDraft";
import { CardAction, CenterRow, Spinner } from "@/pages/gmPages.styles";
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
  const [resumed, setResumed] = useState<StoredClassDraft | null>(null);
  const classQuery = useSavedClass(classId);
  const draftsQuery = useClassDrafts();
  const discard = useDiscardClassDraft();

  if (discard.refreshFailed) {
    return (
      <Alert severity="warning" action={
        <Button color="inherit" disabled={discard.isPending} onClick={() => discard.mutate(undefined)}>
          {t("classes.refreshDrafts")}
        </Button>
      }>
        {t("classes.draftRefreshFailed")}
      </Alert>
    );
  }
  if (classQuery.error) {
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
  const savedDraft = draftsQuery.data?.find((draft) => draft.classId === classId) ?? null;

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
          {discard.error && t("creator.discardFailed", "The changes weren't discarded. Try again.")}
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
            <Button color="inherit" disabled={discard.isPending} onClick={() => discard.mutate(savedDraft.id)}>
              {t("creator.discardDraft", "Discard unsaved changes")}
            </Button>
          )}
        </Stack>
      </Stack>
    );
  }

  if (savedDraft && !resumed) {
    return (
      <Alert
        severity="info"
        action={
          <Stack direction="row" spacing={1}>
            <Button color="inherit" size="small" disabled={discard.isPending} onClick={() => setResumed(savedDraft)}>
              {t("creator.resumeDraft", "Resume")}
            </Button>
            <Button color="inherit" size="small" disabled={discard.isPending} onClick={() => discard.mutate(savedDraft.id)}>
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
