import AddIcon from "@mui/icons-material/Add";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import GpsFixedIcon from "@mui/icons-material/GpsFixed";
import LinkIcon from "@mui/icons-material/Link";
import RemoveIcon from "@mui/icons-material/Remove";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ObrEnemy } from "@/obr/enemies";
import { useEnemyTokenActions } from "@/obr/useEnemyTokenActions";
import { type ObrEnemiesGmState } from "@/obr/useObrEnemies";
import {
  EmptyEnemies,
  EnemyButton,
  EnemyDangerButton,
  EnemyHeader,
  EnemyList,
  EnemyShell,
  EnemySubhead,
  EnemyTitle,
} from "../ObrEnemies.styles";
import { EnemyEditorForm } from "./EnemyEditorForm";
import {
  clampCurrentHealth,
  toObrEnemy,
  type EnemyFormValues,
} from "./enemyForm";
import { enemyErrorMessage } from "./enemyErrorMessage";
import { EnemySummaryCard } from "./EnemySummaryCard";

export function ObrEnemyManager({
  enemies,
  isReady,
  error,
  saveEnemy,
  deleteEnemy,
  updateEnemyHealth,
}: ObrEnemiesGmState) {
  const { t } = useTranslation();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEnemy, setEditingEnemy] = useState<ObrEnemy | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const healthQueueRef = useRef(new Map<string, Promise<ObrEnemy>>());

  const { handleBind, handleClone, tokensByEnemy, handleSelectTokens } =
    useEnemyTokenActions({
      enemies,
      saveEnemy,
      setActionError,
      describeError: (error, fallback) => enemyErrorMessage(error, fallback, t),
    });

  function openCreateForm() {
    setActionError(null);
    setEditingEnemy(null);
    setIsFormOpen(true);
  }

  function openEditForm(enemy: ObrEnemy) {
    setActionError(null);
    setEditingEnemy(enemy);
    setIsFormOpen(true);
  }

  function closeForm() {
    setIsFormOpen(false);
    setEditingEnemy(null);
  }

  async function submitEnemy(values: EnemyFormValues) {
    setActionError(null);
    try {
      await saveEnemy(toObrEnemy(values, editingEnemy?.id));
      closeForm();
    } catch (saveError) {
      setActionError(
        enemyErrorMessage(
          saveError,
          t("obr.enemies.saveFailed", "Could not save enemy"),
          t,
        ),
      );
    }
  }

  async function handleDelete(enemy: ObrEnemy) {
    setActionError(null);
    try {
      await deleteEnemy(enemy.id);
      if (editingEnemy?.id === enemy.id) {
        closeForm();
      }
    } catch (deleteError) {
      setActionError(
        enemyErrorMessage(
          deleteError,
          t("obr.enemies.deleteFailed", "Could not delete enemy"),
          t,
        ),
      );
    }
  }

  async function stepHealth(enemy: ObrEnemy, deltaHealth: number) {
    setActionError(null);
    const previous = healthQueueRef.current.get(enemy.id) ?? Promise.resolve(enemy);
    // Failed clicks keep the last successful server result for the next queued action.
    const update = previous.then(async (current) => {
      try {
        return await updateEnemyHealth(
          enemy.id,
          clampCurrentHealth(current.currentHealth + deltaHealth, current.maxHealth),
        );
      } catch (healthError) {
        setActionError(
          enemyErrorMessage(
            healthError,
            t("obr.enemies.healthFailed", "Could not update health"),
            t,
          ),
        );
        return current;
      }
    });
    healthQueueRef.current.set(enemy.id, update);
    await update;
    if (healthQueueRef.current.get(enemy.id) === update) {
      healthQueueRef.current.delete(enemy.id);
    }
  }

  return (
    <EnemyShell aria-label={t("obr.enemies.gmRegion", "GM enemies")}>
      <EnemyHeader>
        <div>
          <EnemyTitle>
            {t("obr.enemies.gmTitle", "GM enemies {{count}}", {
              count: enemies.length,
            })}
          </EnemyTitle>
          <EnemySubhead>
            {t("obr.enemies.gmSubhead", "Table threats")}
          </EnemySubhead>
        </div>
        <EnemyButton
          type="button"
          onClick={openCreateForm}
          startIcon={<AddIcon />}
        >
          {t("obr.enemies.newEnemy", "New enemy")}
        </EnemyButton>
      </EnemyHeader>

      {isFormOpen && (
        <EnemyEditorForm
          key={editingEnemy?.id ?? "new-enemy"}
          enemy={editingEnemy}
          title={
            editingEnemy
              ? t("obr.enemies.editTitle", "Edit enemy")
              : t("obr.enemies.createTitle", "Add enemy")
          }
          onSubmit={submitEnemy}
          onCancel={closeForm}
        />
      )}

      {actionError && <EmptyEnemies role="alert">{actionError}</EmptyEnemies>}
      {error && (
        <EmptyEnemies role="status">
          {enemyErrorMessage(
            error,
            t("obr.enemies.loadFailed", "Could not load enemies"),
            t,
          )}
        </EmptyEnemies>
      )}
      {!isReady && (
        <EmptyEnemies role="status">
          {t("obr.enemies.loading", "Loading enemies")}
        </EmptyEnemies>
      )}
      {isReady && !error && enemies.length === 0 && (
        <EmptyEnemies role="status">
          {t("obr.enemies.emptyGm", "No enemies yet. Add one for the table.")}
        </EmptyEnemies>
      )}
      {isReady && enemies.length > 0 && (
        <EnemyList>
          {enemies.map((enemy) => (
            <EnemySummaryCard
              key={enemy.id}
              enemy={enemy}
              actions={
                <>
                  <EnemyButton
                    type="button"
                    onClick={() => void stepHealth(enemy, -1)}
                    startIcon={<RemoveIcon />}
                  >
                    {t("obr.enemies.damage", "Damage 1 HP")}
                  </EnemyButton>
                  <EnemyButton
                    type="button"
                    onClick={() => void stepHealth(enemy, 1)}
                    startIcon={<AddIcon />}
                  >
                    {t("obr.enemies.heal", "Heal 1 HP")}
                  </EnemyButton>
                  <EnemyButton
                    type="button"
                    onClick={() => void handleBind(enemy)}
                    startIcon={<LinkIcon />}
                  >
                    {t("obr.enemies.bindToken", "Bind token")}
                  </EnemyButton>
                  {(tokensByEnemy.get(enemy.id)?.length ?? 0) > 0 && (
                    <EnemyButton
                      type="button"
                      onClick={() => void handleSelectTokens(enemy)}
                      startIcon={<GpsFixedIcon />}
                    >
                      {t("obr.enemies.selectToken", "Select token")}
                    </EnemyButton>
                  )}
                  <EnemyButton
                    type="button"
                    onClick={() => void handleClone(enemy)}
                    startIcon={<ContentCopyIcon />}
                  >
                    {t("obr.enemies.clone", "Clone")}
                  </EnemyButton>
                  <EnemyButton
                    type="button"
                    onClick={() => openEditForm(enemy)}
                    startIcon={<EditIcon />}
                  >
                    {t("obr.enemies.edit", "Edit")}
                  </EnemyButton>
                  <EnemyDangerButton
                    type="button"
                    onClick={() => void handleDelete(enemy)}
                    startIcon={<DeleteIcon />}
                  >
                    {t("obr.enemies.delete", "Delete")}
                  </EnemyDangerButton>
                </>
              }
            />
          ))}
        </EnemyList>
      )}
    </EnemyShell>
  );
}
