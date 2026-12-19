import { useTranslation } from "react-i18next";
import { useObrRoomParty, usePromoteObrRoom } from "@/hooks/usePartyRepository";
import { notifyQuietly, useOwlbear } from "@/obr/owlbear";

export function useObrRoomPromotion() {
  const { t } = useTranslation();
  const owlbear = useOwlbear();
  const roomId = owlbear.roomId();
  const promotedRoom = useObrRoomParty(roomId);
  const promoteRoom = usePromoteObrRoom();
  const party = promotedRoom.data ?? promoteRoom.data;

  async function copyInvite(invitePath: string | undefined) {
    if (!invitePath) {
      return;
    }

    const inviteUrl = toAbsoluteInviteUrl(invitePath);
    try {
      await writeClipboardText(inviteUrl);
      await notifyQuietly(
        owlbear,
        t("obr.roster.inviteCopied", "Invite link copied"),
        "SUCCESS",
      );
    } catch {
      await notifyQuietly(
        owlbear,
        t("obr.roster.copyInviteFailed", "Could not copy invite link"),
        "ERROR",
      );
    }
  }

  const promotedPartyName = t(
    "obr.roster.promotedPartyName",
    "Owlbear room party",
  );

  return {
    roomId,
    party,
    copyInvite,
    inviteUrl: party?.invitePath
      ? toAbsoluteInviteUrl(party.invitePath)
      : undefined,
    isPending: promoteRoom.isPending,
    error: promoteRoom.isError
      ? promotionErrorMessage(
          promoteRoom.error,
          t(
            "obr.roster.promoteError",
            "Could not save this Owlbear room party",
          ),
        )
      : null,
    promote: () =>
      promoteRoom.mutate({ obrRoomId: roomId, name: promotedPartyName }),
  };
}

function promotionErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function toAbsoluteInviteUrl(invitePath: string): string {
  if (typeof window === "undefined") {
    return invitePath;
  }

  return new URL(invitePath, window.location.origin).toString();
}

async function writeClipboardText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  try {
    if (!document.execCommand("copy")) {
      throw new Error("Copy command failed");
    }
  } finally {
    document.body.removeChild(textarea);
  }
}
