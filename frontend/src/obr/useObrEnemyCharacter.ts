import { useEffect, useState } from "react";
import { restorePlayerCharacterId } from "./roomCharacterBinding";

export function useObrEnemyCharacter(
  isPlayer: boolean,
  initialCharacterId: string | null,
) {
  const [playerCharacterId, setPlayerCharacterId] =
    useState(initialCharacterId);
  const [
    hasAttemptedPlayerCharacterRestore,
    setHasAttemptedPlayerCharacterRestore,
  ] = useState(Boolean(initialCharacterId));

  useEffect(() => {
    if (!isPlayer || playerCharacterId || hasAttemptedPlayerCharacterRestore) {
      return;
    }

    let active = true;
    void restorePlayerCharacterId()
      .then((storedCharacterId) => {
        if (active && storedCharacterId) {
          setPlayerCharacterId(storedCharacterId);
        }
      })
      .catch(() => {
        // The player popover can still render a specific error state below.
      })
      .finally(() => {
        if (active) {
          setHasAttemptedPlayerCharacterRestore(true);
        }
      });

    return () => {
      active = false;
    };
  }, [hasAttemptedPlayerCharacterRestore, playerCharacterId, isPlayer]);

  const isRestoringPlayerCharacter =
    isPlayer && !playerCharacterId && !hasAttemptedPlayerCharacterRestore;

  return { playerCharacterId, isRestoringPlayerCharacter };
}
