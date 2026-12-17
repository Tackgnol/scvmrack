import { ClassCreator } from "@/components/organisms/class-creator/ClassCreator/ClassCreator";
import { SavedClassCreator } from "@/components/organisms/class-creator/SavedClassCreator/SavedClassCreator";
import { blankDraft } from "@/components/organisms/class-creator/creatorShared.utils";
import { useClassCreatorVisit } from "@/features/classes/useClassCreatorVisit";
import { Alert } from "@mui/material";
import { CenterRow, Spinner } from "@/theme/gmLoading.styles";
import { useTranslation } from "react-i18next";
import type { ClassCreatorVisitProps } from "./ClassCreatorVisit.models";

export function ClassCreatorVisit({ id, draft, onSaved, onDiscarded }: ClassCreatorVisitProps) {
  const { t } = useTranslation();
  const visit = useClassCreatorVisit(id, draft);
  switch (visit.kind) {
    case "loading":
      return <CenterRow><Spinner /></CenterRow>;
    case "login":
      return <Alert severity="warning">{t("classes.loginRequired", "You need to be logged in to forge classes.")}</Alert>;
    case "draftError":
      return <Alert severity="error">{t("creator.draftLoadFailed", "This draft wouldn't load.")}</Alert>;
    case "permissionError":
      return <Alert severity="error">{t("creator.creationStatusFailed", "Class creation status couldn't load. Try again later.")}</Alert>;
    case "banned":
      return <Alert severity="warning">{t("creator.creationBanned", "You cannot create new Custom Classes while a moderation restriction is active. Your existing classes remain available.")}</Alert>;
    case "resume":
      return (
        <>
          {visit.refreshFailed && <Alert severity="warning">{t("creator.classRefreshFailed")}</Alert>}
          <ClassCreator
            classId={visit.record.classId}
            initialDraft={visit.savedDraft ?? visit.record.draft}
            initialDraftRecord={visit.record}
            onSaved={onSaved}
            onDiscarded={onDiscarded}
          />
        </>
      );
    case "edit":
      return <SavedClassCreator classId={visit.id} onSaved={onSaved} />;
    case "new":
      return <ClassCreator classId={null} initialDraft={blankDraft()} onSaved={onSaved} />;
  }
}
