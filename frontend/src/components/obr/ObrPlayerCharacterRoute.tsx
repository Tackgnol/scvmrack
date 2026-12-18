import { ObrSignInCode } from "@/components/molecules/ObrSignInCode/ObrSignInCode";
import { CharacterSheet } from "@/components/organisms/CharacterSheet";
import { ObrTokenBar } from "./ObrTokenBar";
import { ObrSaveRecovery } from "./ObrSaveRecovery/ObrSaveRecovery";
import { ObrOpenInScvmrackButton } from "./ObrOpenInScvmrackButton";
import { ObrAuthedPicker } from "./ObrAuthedPicker";
import { ObrRollPicker } from "./ObrRollPicker/ObrRollPicker";
import { useObrPlayerCharacter } from "@/obr/useObrPlayerCharacter";
import { Button } from "@mui/material";
import { useTranslation } from "react-i18next";
import {
  BrandTitle,
  Centered,
  ErrorText,
  Hint,
  Panel,
  PlayerSheetShell,
  PlayerToolbar,
  Spinner,
} from "./ObrCharacterRoute.styles";

export function ObrPlayerCharacterRoute() {
  const { t } = useTranslation();
  const {
    character,
    isAuthenticated,
    locale,
    loading,
    roomId,
    forgeReady,
    rollPickerOpen,
    rollError,
    forgeError,
    signInError,
    signInProgress,
    openRollPicker,
    closeRollPicker,
    handleRoomRoll,
    handleForge,
    handlePick,
    handleSignIn,
    cancelSignIn,
    handleClassLink,
  } = useObrPlayerCharacter();

  if (loading) {
    return (
      <Centered>
        <Spinner />
      </Centered>
    );
  }

  return (
    <>
      {character ? (
        <PlayerSheetShell>
          {character.id && (
            <PlayerToolbar>
              <ObrTokenBar
                characterId={character.id}
                characterName={character.name ?? "Scvm"}
              />
              {isAuthenticated && (
                <ObrOpenInScvmrackButton characterId={character.id} />
              )}
            </PlayerToolbar>
          )}
          <ObrSaveRecovery />
          <CharacterSheet
            stamping={false}
            onClassLinkClick={(event) => {
              event.preventDefault();
              handleClassLink();
            }}
            onGenerateNew={openRollPicker}
            onKillScvm={openRollPicker}
          />
          {rollError && <ErrorText>{rollError}</ErrorText>}
        </PlayerSheetShell>
      ) : (
        <Centered>
          <Panel>
            <BrandTitle>Scvmrack</BrandTitle>

            <ObrSaveRecovery />

            {isAuthenticated ? (
              <ObrAuthedPicker
                locale={locale}
                onPick={handlePick}
                onRollNew={openRollPicker}
                onForge={() => void handleForge()}
                forgeReady={forgeReady}
              />
            ) : (
              <>
                <Hint>
                  {t(
                    "obr.player.emptyHint",
                    "Roll a wretch to play right now, or sign in to load your warband.",
                  )}
                </Hint>
                <Button fullWidth variant="contained" onClick={openRollPicker}>
                  {t("obr.player.rollScvm", "Roll a scvm")}
                </Button>
                <Button
                  fullWidth
                  variant="outlined"
                  onClick={() => void handleForge()}
                  disabled={!forgeReady}
                >
                  {t("obr.player.forgeScvm", "Forge scvm")}
                </Button>
                <Button fullWidth variant="outlined" onClick={handleSignIn}>
                  {t("obr.player.signIn", "Login")}
                </Button>
                <ObrSignInCode
                  code={signInProgress?.code}
                  onCancel={cancelSignIn}
                />
                {signInError && <ErrorText>{signInError}</ErrorText>}
                {forgeError && <ErrorText>{forgeError}</ErrorText>}
                {rollError && <ErrorText>{rollError}</ErrorText>}
              </>
            )}
          </Panel>
        </Centered>
      )}
      <ObrRollPicker
        open={rollPickerOpen}
        roomId={roomId}
        locale={locale}
        onClose={closeRollPicker}
        onChoose={(classId, classless) =>
          void handleRoomRoll(classId, classless)
        }
      />
    </>
  );
}
