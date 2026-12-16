import { useDiscardClassDraft } from "@/features/classes/useDiscardClassDraft";
import { useRemoveClass } from "@/features/classes/useRemoveClass";
import MorkBorgModal, { ModalButton } from "@/components/molecules/modal/MorkBorgModal";
import { useSnackbar } from "@/SnackbarContext/SnackbarProvider";
import { getUserFacingApiErrorMessage } from "@/utils/errorUtils";
import { Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { RemovalDialogProps } from "./RemovalDialog.models";

/** Confirms discarding a draft or removing a class, naming what each loses. */
export function RemovalDialog({ target, onClose }: RemovalDialogProps) {
  const { t } = useTranslation();
  const { showError } = useSnackbar();
  const draft = target?.kind === "draft";
  const discard = useDiscardClassDraft();
  const remove = useRemoveClass();
  const pending = discard.isPending || remove.isPending;
  const confirm = () => {
    if (!target || pending) {
      return;
    }
    if (target.kind === "draft") {
      discard.mutate(target.id, {
        onSuccess: (refreshed) => { if (refreshed) { onClose(); } },
        onError: (error) => showError(getUserFacingApiErrorMessage(error, t, t("classes.discardFailed", "The draft wasn't discarded. Try again."))),
      });
    } else {
      remove.mutate(target.id, {
        onSuccess: onClose,
        onError: (error) => showError(getUserFacingApiErrorMessage(error, t, t("classes.removeFailed", "The class wasn't removed. Try again."))),
      });
    }
  };

  return (
    <MorkBorgModal
      role="alertdialog"
      open={target !== null}
      onClose={() => { if (!pending) { onClose(); } }}
      title={discard.refreshFailed ? t("classes.draftRefreshFailed") : draft ? t("classes.discardConfirm", "Discard this unfinished draft?") : t("classes.removeConfirm", "Remove this class?")}
      maxWidth="xs"
      actions={
        <>
          <ModalButton variant="secondary" disabled={pending} onClick={onClose}>
            {t("actions.cancel", "Cancel")}
          </ModalButton>
          <ModalButton variant={discard.refreshFailed ? "secondary" : "danger"} disabled={pending} onClick={confirm}>
            {discard.refreshFailed ? t("classes.refreshDrafts") : draft ? t("classes.discard", "Discard") : t("classes.remove", "Remove")}
          </ModalButton>
        </>
      }
    >
      {!discard.refreshFailed && <Typography>
        {draft
          ? t("classes.discardLoss", "\u201c{{name}}\u201d will be permanently deleted.", { name: target?.name ?? "" })
          : t(
              "classes.removeLoss",
              "\u201c{{name}}\u201d will be deleted if unused. If scvm still use it, it will be archived and their rules will stay intact.",
              { name: target?.name ?? "" },
            )}
      </Typography>}
    </MorkBorgModal>
  );
}
