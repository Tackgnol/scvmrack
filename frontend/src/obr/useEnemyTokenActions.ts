import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  bindEnemyToSelection,
  rebindTokenToEnemy,
  type ObrEnemy,
} from "./enemies";
import { cloneEnemy } from "./enemyClone";
import { useOwlbear } from "./owlbear";
import { useEnemyTokens } from "./useEnemyTokens";
import type { ObrEnemiesGmState } from "./useObrEnemies";

export function useEnemyTokenActions({
  enemies,
  saveEnemy,
  setActionError,
  describeError,
}: Pick<ObrEnemiesGmState, "enemies" | "saveEnemy"> & {
  setActionError: (message: string | null) => void;
  describeError: (error: unknown, fallback: string) => string;
}) {
  const { t } = useTranslation();
  const owlbear = useOwlbear();
  const enemiesRef = useRef(enemies);
  useEffect(() => {
    enemiesRef.current = enemies;
  });
  // Names handed out to clones this session; the enemies query can lag a
  // burst of copies, so this keeps "Skeleton 2/3/4" from colliding.
  const cloneNamesRef = useRef<string[]>([]);
  const copyQueueRef = useRef<Promise<void> | null>(null);

  async function handleClone(enemy: ObrEnemy): Promise<ObrEnemy | null> {
    setActionError(null);
    try {
      const clone = cloneEnemy(enemy, [
        ...enemiesRef.current.map((existing) => existing.name),
        ...cloneNamesRef.current,
      ]);
      cloneNamesRef.current.push(clone.name);
      return await saveEnemy(clone);
    } catch (cloneError) {
      setActionError(
        describeError(
          cloneError,
          t("obr.enemies.cloneFailed", "Could not clone enemy"),
        ),
      );
      return null;
    }
  }

  async function handleTokenCopied(enemyId: string, itemId: string) {
    const source = enemiesRef.current.find((enemy) => enemy.id === enemyId);
    if (!source) {
      return;
    }
    const clone = await handleClone(source);
    if (clone) {
      await rebindTokenToEnemy(itemId, clone);
    }
  }

  const tokensByEnemy = useEnemyTokens((enemyId, itemId) => {
    copyQueueRef.current = (copyQueueRef.current ?? Promise.resolve())
      .then(() => handleTokenCopied(enemyId, itemId))
      .catch(() => {});
  });

  async function handleSelectTokens(enemy: ObrEnemy) {
    const tokenIds = tokensByEnemy.get(enemy.id) ?? [];
    if (tokenIds.length > 0) {
      await owlbear.selectTokens(tokenIds);
    }
  }

  async function handleBind(enemy: ObrEnemy) {
    setActionError(null);
    try {
      const count = await bindEnemyToSelection(enemy);
      if (count === 0) {
        await owlbear.notify(
          t("obr.enemies.selectTokenFirst", "Select a token on the map first"),
          "WARNING",
        );
        return;
      }

      await owlbear.notify(
        count === 1
          ? t("obr.enemies.bindSuccessOne", "Bound {{name}} to 1 token", {
              name: enemy.name,
            })
          : t(
              "obr.enemies.bindSuccessMany",
              "Bound {{name}} to {{count}} tokens",
              {
                name: enemy.name,
                count,
              },
            ),
        "SUCCESS",
      );
    } catch (bindError) {
      const message = describeError(
        bindError,
        t("obr.enemies.bindFailed", "Could not bind enemy"),
      );
      setActionError(message);
      await owlbear.notify(message, "ERROR");
    }
  }

  return { handleBind, handleClone, tokensByEnemy, handleSelectTokens };
}
