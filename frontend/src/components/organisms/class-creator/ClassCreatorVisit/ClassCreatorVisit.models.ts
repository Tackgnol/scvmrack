export type ClassCreatorVisitProps = {
  id: number | null;
  draft: number | null;
  onSaved: (id: number) => void;
  onDiscarded: () => void;
};
