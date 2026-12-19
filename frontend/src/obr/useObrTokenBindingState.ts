import { notifyQuietly, useOwlbear } from "@/obr/owlbear";
import { bindRoomSelectedTokens } from "@/obr/roomTokenMetadata";
import { useTranslation } from "react-i18next";
import OBR from "@owlbear-rodeo/sdk";
import { useEffect, useState } from "react";
import {
  EMPTY_SELECTION_STATE,
  getSelectedTokenBindingState,
  type SelectionBindingState,
} from "@tackgnol/rpgtools-owlbear";
import { scvmrackObrExtension } from "@/obr/extension";
import { sdkOwlbear } from "./owlbear";

/** Reads whether the selected tokens (or `selectedIds`) exist and carry a scvm binding. */
function readSelectedTokenBindingState(selectedIds?: string[]) {
  return getSelectedTokenBindingState(scvmrackObrExtension, OBR, selectedIds);
}

export function useObrTokenBindingState(
  characterId: string,
  characterName: string,
) {
  const { t } = useTranslation();
  const owlbear = useOwlbear();
  const [busy, setBusy] = useState(false);

  const [selection, setSelection] = useState<SelectionBindingState>(
    EMPTY_SELECTION_STATE,
  );

  useEffect(
    () =>
      sdkOwlbear.whenReady((isActive) => {
        const refreshSelection = async (selectedIds?: string[]) => {
          try {
            const next = await readSelectedTokenBindingState(selectedIds);
            if (isActive()) {
              setSelection(next);
            }
          } catch {
            if (isActive()) {
              setSelection(EMPTY_SELECTION_STATE);
            }
          }
        };

        void refreshSelection();
        const unsubscribePlayer = OBR.player.onChange((player) => {
          void refreshSelection(player.selection ?? []);
        });
        const unsubscribeItems = OBR.scene.items.onChange(() => {
          void refreshSelection();
        });
        const unsubscribeSceneReady = OBR.scene.onReadyChange((ready) => {
          if (!ready) {
            setSelection(EMPTY_SELECTION_STATE);
            return;
          }
          void refreshSelection();
        });

        return () => {
          unsubscribePlayer?.();
          unsubscribeItems?.();
          unsubscribeSceneReady?.();
        };
      }),
    [],
  );

  async function handleBind() {
    if (!selection.hasSelection) {
      await owlbear.notify(
        t("obr.player.selectTokenFirst", "Select a token on the map first"),
        "WARNING",
      );
      return;
    }

    setBusy(true);
    try {
      const result = await bindRoomSelectedTokens({
        roomId: owlbear.roomId(),
        playerId: await owlbear.playerId(),
        characterId,
        characterName,
      });
      const count = result.count;
      if (count > 0) {
        const boundLabel = selection.hasBoundToken
          ? t("obr.player.reboundNotification", "Re-bound")
          : t("obr.player.boundNotification", "Bound");
        await owlbear.notify(
          count === 1
            ? t("obr.player.bindSuccessOne", "{{action}} {{name}} to 1 token", {
                action: boundLabel,
                name: characterName,
              })
            : t(
                "obr.player.bindSuccessMany",
                "{{action}} {{name}} to {{count}} tokens",
                { action: boundLabel, name: characterName, count },
              ),
          "SUCCESS",
        );
        setSelection(await readSelectedTokenBindingState());
      } else {
        setSelection(EMPTY_SELECTION_STATE);
        await owlbear.notify(
          t("obr.player.selectTokenFirst", "Select a token on the map first"),
          "WARNING",
        );
      }
    } catch {
      await notifyQuietly(
        owlbear,
        t("obr.player.bindFailed", "Could not bind. Open a scene first."),
        "ERROR",
      );
    }
    setBusy(false);
  }

  return { selection, busy, handleBind };
}
