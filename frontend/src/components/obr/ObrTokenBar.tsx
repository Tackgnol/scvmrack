import { useTranslation } from "react-i18next";
import {
  BindBar,
  BindButton,
  BindHint,
  BindStatus,
} from "./ObrTokenBar.styles";
import { useObrTokenBindingState } from "@/obr/useObrTokenBindingState";

// OBR-only action strip above the sheet: bind the active scvm to the selected
// token on the map. Notifications give feedback so the player knows it landed.
export function ObrTokenBar({
  characterId,
  characterName,
}: {
  characterId: string;
  characterName: string;
}) {
  const { t } = useTranslation();
  const { selection, busy, handleBind } = useObrTokenBindingState(
    characterId,
    characterName,
  );
  const selectedLabel = selection.hasSelection
    ? selection.selectedCount === 1
      ? t("obr.player.oneTokenSelected", "1 token selected")
      : t("obr.player.manyTokensSelected", "{{count}} tokens selected", {
          count: selection.selectedCount,
        })
    : t("obr.player.noTokenSelected", "No token selected");
  const actionLabel = selection.hasSelection
    ? selection.hasBoundToken
      ? t("obr.player.rebindSelectedToken", "Re-bind selected token")
      : t("obr.player.bindSelectedToken", "Bind to selected token")
    : t("obr.player.selectTokenToBind", "Select token to bind");

  return (
    <BindBar>
      <BindStatus aria-live="polite">
        {selection.hasBoundToken
          ? t("obr.player.boundTokenSelected", "Bound token selected")
          : selectedLabel}
      </BindStatus>
      <BindButton
        type="button"
        onClick={handleBind}
        disabled={busy || !selection.hasSelection}
      >
        {busy ? t("obr.player.binding", "Binding") : actionLabel}
      </BindButton>
      {!selection.hasSelection && (
        <BindHint>{t("obr.player.bindingHelp")}</BindHint>
      )}
    </BindBar>
  );
}
