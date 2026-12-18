import { WarbandCardView } from "@/components/organisms/party/WarbandCardView";
import {
  toWarbandMemberFromCard,
  type CompactWarbandCard,
} from "@/components/organisms/party/warbandMember";
import { useObrCard, type ObrCardCharacter } from "@/obr/useObrCard";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { CardShell, StatusButton, StatusFrame } from "./ObrCard.styles";

export type { ObrCardCharacter };

type ObrCardRouteProps = {
  characterId?: string | null;
  roomId?: string | null;
  tokenId?: string | null;
};

type ObrCardProps = {
  card: ObrCardCharacter | null;
  error?: string | null;
  isLoading?: boolean;
  action?: {
    label: string;
    busyLabel: string;
    onClick: () => Promise<void>;
  } | null;
};

export function ObrCardRoute({
  characterId = getObrCardCharacterId(),
  roomId = getObrCardRoomId(),
  tokenId = getObrCardTokenId(),
}: ObrCardRouteProps) {
  const { t } = useTranslation();
  const { id, card, isLoading, isFetching, isError, canUnbind, unbindToken } =
    useObrCard({ characterId, roomId, tokenId });

  const notFoundAction =
    canUnbind && id && !card && !isLoading && !isFetching && !isError
      ? {
          label: t("obr.card.unbindToken", "Unbind token"),
          busyLabel: t("obr.card.unbindingToken", "Unbinding"),
          onClick: unbindToken,
        }
      : null;

  if (!id) {
    return <ObrCard card={null} error={t("obr.card.missingId", "Missing scvm id")} />;
  }

  // isFetching stays true during the background refetch that `placeholderData`
  // bridges (e.g. a locale switch) — only gate on isLoading (no data at all
  // yet) so that bridge doesn't get blanked back to the loading skeleton.
  if (isLoading) {
    return <ObrCard card={null} isLoading />;
  }

  if (isError) {
    return <ObrCard card={null} error={t("obr.card.loadFailed", "Could not load scvm")} />;
  }

  return (
    <ObrCard
      card={card}
      error={card ? null : t("obr.card.notFound", "Scvm not found")}
      action={notFoundAction}
    />
  );
}

export function ObrCard({
  card,
  error = null,
  isLoading = false,
  action = null,
}: ObrCardProps) {
  const { t } = useTranslation();
  const [isActionBusy, setIsActionBusy] = useState(false);

  async function handleAction() {
    if (!action) {
      return;
    }

    setIsActionBusy(true);
    await action.onClick().finally(() => {
      setIsActionBusy(false);
    });
  }

  if (isLoading) {
    return (
      <CardShell>
        <StatusFrame role="status">
          {t("obr.card.loading", "Loading scvm")}
        </StatusFrame>
      </CardShell>
    );
  }

  if (error || !card) {
    return (
      <CardShell>
        <StatusFrame role="status">
          <span>{error ?? t("obr.card.notFound", "Scvm not found")}</span>
          {action && (
            <StatusButton
              type="button"
              disabled={isActionBusy}
              onClick={() => void handleAction()}
            >
              {isActionBusy ? action.busyLabel : action.label}
            </StatusButton>
          )}
        </StatusFrame>
      </CardShell>
    );
  }

  const member = toWarbandMemberFromCard(card as CompactWarbandCard, {
    armorNone: t("gm.armorNone", "None"),
    unarmed: t("gm.unarmed", "Unarmed"),
    unnamedScvm: t("obr.common.unnamedScvm", "Unnamed scvm"),
    classless: t("obr.common.classless", "Classless"),
  });

  return (
    <CardShell>
      <WarbandCardView member={member} />
    </CardShell>
  );
}

function getObrCardCharacterId(search = window.location.search): string | null {
  const id = new URLSearchParams(search).get("id")?.trim();
  return id ? id : null;
}

function getObrCardRoomId(search = window.location.search): string | null {
  const room = new URLSearchParams(search).get("room")?.trim();
  return room ? room : null;
}

function getObrCardTokenId(search = window.location.search): string | null {
  const token = new URLSearchParams(search).get("token")?.trim();
  return token ? token : null;
}
