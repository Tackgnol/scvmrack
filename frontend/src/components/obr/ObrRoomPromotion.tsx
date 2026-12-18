import { useTranslation } from "react-i18next";
import { useObrRoomPromotion } from "@/obr/useObrRoomPromotion";
import { ObrRoomAttach } from "./ObrRoomAttach";
import { ObrRoomPoolSummary } from "./ObrRoomPoolSummary/ObrRoomPoolSummary";
import {
  PromotionButton,
  PromotionCopyButton,
  PromotionError,
  PromotionLink,
  PromotionLinks,
  PromotionPanel,
} from "./ObrPartyRoster.styles";

export function ObrRoomPromotion() {
  const { t } = useTranslation();
  const { roomId, party, copyInvite, inviteUrl, isPending, error, promote } =
    useObrRoomPromotion();
  if (party) {
    return (
      <PromotionPanel aria-label="Room promotion">
        {party.invitePath ? (
          <PromotionLinks aria-label="Saved party links">
            <PromotionCopyButton
              type="button"
              title={inviteUrl}
              aria-label={t(
                "obr.roster.copyInviteLink",
                "Copy invite link {{path}}",
                { path: party.invitePath },
              )}
              onClick={() => void copyInvite(party.invitePath)}
            >
              {t("obr.roster.inviteLink", "Invite {{path}}", {
                path: party.invitePath,
              })}
            </PromotionCopyButton>
            <PromotionLink
              href={`/party/${party.id}`}
              target="_blank"
              rel="noreferrer"
            >
              {t("obr.roster.manageLink", "Manage in scvmrack")}
            </PromotionLink>
          </PromotionLinks>
        ) : (
          <PromotionLinks aria-label="Saved party links">
            {t("obr.roster.roomBoardActive", "Room board active")}
            {" — "}
            {t(
              "obr.roster.signInForInvite",
              "Sign in as the owner to manage invites",
            )}
          </PromotionLinks>
        )}
        {!party.invitePath && <ObrRoomPoolSummary roomId={roomId} />}
      </PromotionPanel>
    );
  }

  return (
    <PromotionPanel aria-label="Room promotion">
      <PromotionButton disabled={isPending} type="button" onClick={promote}>
        {isPending
          ? t("obr.roster.moving", "Moving")
          : t("obr.roster.moveParty", "Move party to scvmrack")}
      </PromotionButton>
      {error && <PromotionError role="alert">{error}</PromotionError>}
      <ObrRoomAttach roomId={roomId} />
    </PromotionPanel>
  );
}
