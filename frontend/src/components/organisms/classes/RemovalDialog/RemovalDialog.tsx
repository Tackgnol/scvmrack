import { DiscardDraftDialog } from "@/components/organisms/classes/DiscardDraftDialog/DiscardDraftDialog";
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
  const discard = useDiscardClassDraft();
  const remove = useRemoveClass();
  if (!target) {
    return null;
  }
  if (target.kind === "draft") {
    return (
      <DiscardDraftDialog
        name={target.name}
        pending={discard.isPending}
        refreshFailed={discard.refreshFailed}
        onClose={onClose}
        onConfirm={() => discard.mutate(target.id, {
          onSuccess: (refreshed) => {
            if (refreshed) {
              onClose();
            }
          },
          onError: (error) => showError(getUserFacingApiErrorMessage(error, t, t("classes.discardFailed", "The draft wasn't discarded. Try again."))),
        })}
      />
    );
  }
  const confirm = () => remove.mutate(target.id, {
    onSuccess: onClose,
    onError: (error) => showError(getUserFacingApiErrorMessage(error, t, t("classes.removeFailed", "The class wasn't removed. Try again."))),
  });
  return (
    <MorkBorgModal
      role="alertdialog"
      open
      onClose={onClose}
      title={t("classes.removeConfirm", "Remove this class?")}
      maxWidth="xs"
      actions={
        <>
          <ModalButton variant="secondary" disabled={remove.isPending} onClick={onClose}>
            {t("actions.cancel", "Cancel")}
          </ModalButton>
          <ModalButton variant="danger" disabled={remove.isPending} onClick={confirm}>
            {t("classes.remove", "Remove")}
          </ModalButton>
        </>
      }
    >
      <Typography>
        {t("classes.removeLoss", "“{{name}}” will be deleted if unused. If scvm still use it, it will be archived and their rules will stay intact.", { name: target.name })}
      </Typography>
    </MorkBorgModal>
  );
}
