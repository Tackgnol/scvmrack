import MorkBorgModal, { ModalButton } from "@/components/molecules/modal/MorkBorgModal";
import { useTranslation } from "react-i18next";
import type { DiscardDraftDialogProps } from "./DiscardDraftDialog.models";

export function DiscardDraftDialog({ name, pending, refreshFailed, onClose, onConfirm }: DiscardDraftDialogProps) {
  const { t } = useTranslation();
  const close = () => {
    if (!pending && !refreshFailed) {
      onClose();
    }
  };

  return (
    <MorkBorgModal
      role="alertdialog"
      open
      onClose={close}
      title={refreshFailed ? t("classes.draftRefreshFailed") : t("classes.discardConfirm", "Discard this unfinished draft?")}
      maxWidth="xs"
      actions={
        <>
          {!refreshFailed && (
            <ModalButton variant="secondary" disabled={pending} onClick={close}>
              {t("actions.cancel", "Cancel")}
            </ModalButton>
          )}
          <ModalButton variant={refreshFailed ? "secondary" : "danger"} disabled={pending} onClick={onConfirm}>
            {refreshFailed ? t("classes.refreshDrafts") : t("classes.discard", "Discard")}
          </ModalButton>
        </>
      }
    >
      {!refreshFailed && (
        <p>
          {name
            ? t("classes.discardLoss", "“{{name}}” will be permanently deleted.", { name })
            : t("creator.draftDiscardLoss", "This unfinished draft will be permanently deleted.")}
        </p>
      )}
    </MorkBorgModal>
  );
}
