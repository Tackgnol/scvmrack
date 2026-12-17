export type PublishDialogProps = {
  /** The class being published. */
  target: { id: number; name: string };
  onClose: () => void;
};
