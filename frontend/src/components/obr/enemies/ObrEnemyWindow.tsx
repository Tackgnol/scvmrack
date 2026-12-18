import { useTranslation } from "react-i18next";
import { useObrRole } from "@/hooks/useObrRole";
import { useObrEnemyCharacter } from "@/obr/useObrEnemyCharacter";
import { useObrRoomId } from "@/obr/useObrRoomId";
import { EnemyStatusScreen } from "./EnemyStatusScreen";
import { ObrEnemyGmWindow } from "./ObrEnemyGmWindow";
import { ObrEnemyPlayerWindow } from "./ObrEnemyPlayerWindow";
import type { ObrEnemyWindowProps } from "./ObrEnemyWindow.models";
import { getSearchParam } from "./ObrEnemyWindow.utils";

export function ObrEnemyWindow({
  enemyId = getSearchParam("id"),
  roomId: initialRoomId = getSearchParam("room"),
  characterId: initialCharacterId = getSearchParam("character"),
}: ObrEnemyWindowProps) {
  const { t } = useTranslation();
  const role = useObrRole();
  const readyRoomId = useObrRoomId();
  const roomId = initialRoomId || readyRoomId;
  const { playerCharacterId, isRestoringPlayerCharacter } =
    useObrEnemyCharacter(role === "PLAYER", initialCharacterId);
  if (!enemyId) {
    return (
      <EnemyStatusScreen
        message={t("obr.enemies.missingId", "Missing enemy id")}
      />
    );
  }

  if (!roomId || !role || isRestoringPlayerCharacter) {
    return (
      <EnemyStatusScreen
        message={t("obr.enemies.loading", "Loading enemies")}
      />
    );
  }

  if (role === "GM") {
    return <ObrEnemyGmWindow enemyId={enemyId} roomId={roomId} />;
  }

  return (
    <ObrEnemyPlayerWindow
      enemyId={enemyId}
      roomId={roomId}
      characterId={playerCharacterId}
    />
  );
}
