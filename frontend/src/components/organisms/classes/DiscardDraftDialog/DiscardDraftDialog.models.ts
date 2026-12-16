export type DiscardDraftDialogProps = {
  name: string;
  pending: boolean;
  refreshFailed: boolean;
  onClose: () => void;
  onConfirm: () => void;
};
