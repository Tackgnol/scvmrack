import { openObrSessionTab } from "@/auth/obrAuthClient";
import { useCharacter } from "@/CharacterContext/CharacterContext";
import { claimAssignedObrCharacter } from "@/obr/obrApiClient";
import { useOwlbear } from "@/obr/owlbear";
import {
  announceCharacterCardChanged,
  currentRoomActor,
  forgetPlayerCharacterId,
  isCharacterInCurrentRoom,
  onRosterChanged,
  rememberPlayerCharacterId,
  restorePlayerCharacterId,
  type ObrRoomActor,
} from "@/obr/roomCharacterBinding";
import { useObrSession } from "@/obr/useObrSession";
import { openClassDetails } from "@/obr/openClassDetails";
import { writeCharacter } from "@/api/characterCache";
import { getApiLocale } from "@/hooks/utils";
import { getApiErrorCode } from "@/utils/errorUtils";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

export function useObrPlayerCharacter() {
  const { i18n, t } = useTranslation();
  const owlbear = useOwlbear();
  const { character, setCharacterId, generateNew } = useCharacter();
  const { isLoading, isAuthenticated, signIn, cancelSignIn, signInProgress } =
    useObrSession();
  const queryClient = useQueryClient();
  const locale = getApiLocale(i18n.language);
  const characterId = character?.id ?? null;
  const [signInError, setSignInError] = useState<string | null>(null);
  const [forgeError, setForgeError] = useState<string | null>(null);
  const [roomActor, setRoomActor] = useState<ObrRoomActor | null>(null);
  const [rollError, setRollError] = useState<string | null>(null);
  const [rollPickerOpen, setRollPickerOpen] = useState(false);
  const [isRestoringCharacter, setIsRestoringCharacter] = useState(true);
  const restoreCheckedRef = useRef(false);
  const restoreInFlightRef = useRef(false);
  const restoreAssignedCharacterRef = useRef<
    (force?: boolean) => Promise<void>
  >(async () => {});
  const setCharacterIdRef = useRef(setCharacterId);
  const characterIdRef = useRef(characterId);
  const lastCardPulseRef = useRef<{
    characterId: string;
    updatedAt: string;
  } | null>(null);

  const openRollPicker = () => {
    setRollError(null);
    setRollPickerOpen(true);
  };

  useEffect(
    () =>
      owlbear.whenReady((isActive) => {
        void currentRoomActor()
          .then((actor) => {
            if (isActive()) {
              setRoomActor(actor);
            }
          })
          .catch(() => undefined);
      }),
    [owlbear],
  );

  useEffect(() => {
    setCharacterIdRef.current = setCharacterId;
  }, [setCharacterId]);

  useEffect(() => {
    characterIdRef.current = characterId;
  }, [characterId]);

  useEffect(() => {
    restoreAssignedCharacterRef.current = async (force = false) => {
      if (characterId) {
        restoreCheckedRef.current = true;
        setIsRestoringCharacter(false);
        return;
      }

      if (restoreInFlightRef.current) {
        return;
      }
      if (!force && restoreCheckedRef.current) {
        return;
      }

      restoreInFlightRef.current = true;
      setIsRestoringCharacter(true);

      try {
        const storedCharacterId = await restorePlayerCharacterId();

        if (storedCharacterId) {
          let selectedCharacterId = storedCharacterId;

          try {
            const actor = await currentRoomActor();
            const claimedCharacter = await claimAssignedObrCharacter({
              roomId: actor.roomId,
              playerId: actor.playerId,
              locale,
            });
            const claimedCharacterId = claimedCharacter.id?.trim();

            if (claimedCharacterId) {
              selectedCharacterId = claimedCharacterId;
              writeCharacter(
                queryClient,
                claimedCharacterId,
                locale,
                claimedCharacter,
              );
            }
          } catch {
            // Existing player metadata can still point at a character the current
            // session owns. Claiming is only required for GM-assigned scvms.
          }

          await setCharacterIdRef.current(selectedCharacterId);
        }
      } catch {
        // Missing or unreadable OBR metadata should fall through to the normal
        // roll/sign-in empty state.
      }

      restoreCheckedRef.current = true;
      restoreInFlightRef.current = false;
      setIsRestoringCharacter(false);
    };
  }, [characterId, locale, queryClient]);

  useEffect(() => {
    let active = true;

    queueMicrotask(() => {
      if (active) {
        void restoreAssignedCharacterRef.current();
      }
    });

    return () => {
      active = false;
    };
  }, [characterId, locale, queryClient]);

  useEffect(() => {
    const refreshBinding = () => {
      restoreCheckedRef.current = false;
      void restoreAssignedCharacterRef.current(true);
    };
    window.addEventListener("focus", refreshBinding);
    return () => window.removeEventListener("focus", refreshBinding);
  }, []);
  useEffect(
    () =>
      owlbear.whenReady((isActive) =>
        onRosterChanged(owlbear, () => {
          restoreCheckedRef.current = false;
          queueMicrotask(() => {
            if (!isActive()) {
              return;
            }
            const shownId = characterIdRef.current;
            if (!shownId) {
              void restoreAssignedCharacterRef.current(true);
              return;
            }
            void isCharacterInCurrentRoom(queryClient, shownId)
              .then(async (inRoom) => {
                if (
                  inRoom ||
                  !isActive() ||
                  characterIdRef.current !== shownId
                ) {
                  return;
                }
                // The server confirmed the removal, so stale metadata must not restore the sheet.
                restoreCheckedRef.current = true;
                void forgetPlayerCharacterId().catch(() => undefined);
                // Queued edits stay queued; they must not hold the removed id in the URL.
                await setCharacterIdRef.current(null, { ignoreBlocker: true });
              })
              .catch(() => undefined);
          });
        }),
      ),
    [owlbear, queryClient],
  );

  useEffect(() => {
    if (characterId) {
      restoreCheckedRef.current = true;
      setIsRestoringCharacter(false);
    }
  }, [characterId]);

  useEffect(() => {
    const characterId = character?.id;
    const updatedAt = character?.updatedAt;
    if (!characterId || !updatedAt) {
      return;
    }

    const previous = lastCardPulseRef.current;
    lastCardPulseRef.current = { characterId, updatedAt };

    if (
      !previous ||
      previous.characterId !== characterId ||
      previous.updatedAt === updatedAt
    ) {
      return;
    }

    void announceCharacterCardChanged(characterId);
  }, [character?.id, character?.updatedAt]);

  async function handleRoomRoll(classId: number | null, classless = false) {
    setRollPickerOpen(false);
    setRollError(null);
    try {
      const actor = await currentRoomActor();
      generateNew(classId, {
        replace: !isAuthenticated,
        obrRoomId: actor.roomId,
        obrPlayerId: actor.playerId,
        ...(classless ? { classless: true } : {}),
        onError: (error) => {
          const code = getApiErrorCode(error);
          if (code === "PARTY_FULL") {
            setRollError(
              t(
                "obr.player.partyFull",
                "This room's party is full. Ask the GM to make room.",
              ),
            );
          } else if (
            code === "CLASS_NOT_AVAILABLE" ||
            code === "CLASSLESS_NOT_AVAILABLE"
          ) {
            setRollPickerOpen(true);
          }
        },
      });
    } catch {
      setRollError(
        t("obr.player.rollFailed", "Could not roll a scvm. Try again."),
      );
    }
  }
  async function handleForge() {
    setForgeError(null);
    if (!roomActor) {
      return;
    }
    try {
      const params = new URLSearchParams({
        to: "forge",
        obrRoom: roomActor.roomId,
        obrPlayer: roomActor.playerId,
      });
      await openObrSessionTab(`/obr-open?${params}`);
    } catch {
      setForgeError(
        t(
          "obr.player.forgeFailed",
          "Could not open the forge. Allow popups and try again.",
        ),
      );
    }
  }

  async function handleSignIn() {
    setSignInError(null);
    try {
      await signIn();
    } catch (e) {
      const reason = e instanceof Error ? e.message : "failed";
      setSignInError(
        reason === "popup-blocked"
          ? t(
              "obr.player.popupBlocked",
              "Allow the sign-in popup, then try again.",
            )
          : t("obr.player.signInFailed", "Sign-in did not complete."),
      );
    }
  }

  async function handlePick(id: string) {
    try {
      await rememberPlayerCharacterId(id);
      await setCharacterId(id);
    } catch {
      setRollError(t("obr.player.pickFailed", "Could not select this scvm"));
    }
  }

  function handleClassLink() {
    if (character?.classId) {
      void openClassDetails(character.classId).catch(() => {
        void owlbear.notify(t("obr.player.openInScvmrackFailed"), "ERROR");
      });
    }
  }

  return {
    character,
    isAuthenticated,
    locale,
    loading: !character && (isLoading || isRestoringCharacter),
    roomId: owlbear.roomId(),
    forgeReady: Boolean(roomActor),
    rollPickerOpen,
    rollError,
    forgeError,
    signInError,
    signInProgress,
    openRollPicker,
    closeRollPicker: () => setRollPickerOpen(false),
    handleRoomRoll,
    handleForge,
    handlePick,
    handleSignIn,
    cancelSignIn,
    handleClassLink,
  };
}
