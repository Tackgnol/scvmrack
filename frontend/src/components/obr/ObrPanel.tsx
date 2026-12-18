import { ObrLayout } from "@/ObrLayout";
import { ObrCharacterRoute } from "./ObrCharacterRoute";
import { useObrContextMenu } from "@/obr/useObrContextMenu";

export function ObrPanel() {
  useObrContextMenu();
  return (
    <ObrLayout>
      <ObrCharacterRoute />
    </ObrLayout>
  );
}
