import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { fetchObrCards, type ObrCard } from "@/api/obr";
import { obrKeys } from "@/api/obrKeys";
import { getApiLocale } from "@/hooks/utils";
import { SCVM_CARD_POPOVER_ID } from "./contextMenu";
import { notifyQuietly, useOwlbear } from "./owlbear";
import type { ObrRole } from "./owlbear.models";
import { unbindTokenInScene } from "./tokenSceneBinding";

export type { ObrCard as ObrCardCharacter } from "@/api/obr";

export type UseObrCardInput = {
  characterId?: string | null;
  roomId?: string | null;
  tokenId?: string | null;
};

/**
 * Public Owlbear feature hook for a standalone token card popover.
 * Owns card query caching, GM role lookup, and scene token unbinding behind the OBR feature boundary.
 */
export function useObrCard({
  characterId,
  roomId,
  tokenId,
}: UseObrCardInput) {
  const { i18n, t } = useTranslation();
  const owlbear = useOwlbear();
  const [role, setRole] = useState<{ room: string; token: string; value: ObrRole } | null>(null);
  const locale = getApiLocale(i18n.language);
  const id = characterId?.trim() ?? "";
  const room = roomId?.trim() ?? "";
  const token = tokenId?.trim() ?? "";

  const {
    data: cardQueryData,
    isLoading,
    isFetching,
    isError,
  } = useQuery({
    queryKey: obrKeys.cardSet(room, [id], locale),
    queryFn: () => fetchObrCards([id], room, locale),
    enabled: id.length > 0 && room.length > 0,
    // Locale is part of the key, so switching it looks like a brand-new query.
    // Keep showing the previous locale's card while the new one loads instead
    // of blanking to the loading skeleton (RPG-56).
    placeholderData: (previous, previousQuery) => {
      const [, , previousRoom, previousIds] = previousQuery?.queryKey ?? [];
      return previousRoom === room && previousIds?.[0] === id ? previous : undefined;
    },
  });

  const cards = cardQueryData as ObrCard[] | undefined;
  const card = cards?.[0] ?? null;
  const canUnbind = role?.value === "GM" && role.room === room && role.token === token && token.length > 0;

  useEffect(() => {
    let active = true;
    if (!token) {
      setRole(null);
      return () => {
        active = false;
      };
    }

    void owlbear
      .role()
      .then((nextRole) => {
        if (active) {
          setRole({ room, token, value: nextRole });
        }
      })
      .catch(() => {
        if (active) {
          setRole(null);
        }
      });

    return () => {
      active = false;
    };
  }, [owlbear, token, room]);

  const unbindToken = useCallback(async () => {
    if (!token) {
      return;
    }

    try {
      await unbindTokenInScene(token);
      await Promise.all([
        notifyQuietly(
          owlbear,
          t("obr.card.unboundToken", "Token unbound"),
          "SUCCESS",
        ),
        owlbear.closePopover(SCVM_CARD_POPOVER_ID),
      ]);
    } catch {
      await notifyQuietly(
        owlbear,
        t("obr.card.unbindFailed", "Could not unbind token"),
        "ERROR",
      );
    }
  }, [owlbear, t, token]);

  return {
    id,
    card,
    isLoading,
    isFetching,
    isError,
    canUnbind,
    unbindToken,
  };
}
