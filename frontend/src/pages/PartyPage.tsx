import { useEffect, useSyncExternalStore } from "react";
import { PartyManagementView } from "@/components/organisms/party/PartyManagementView";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { appHistory } from "@/router/history";
import { buildPartyCharacterPath } from "@/router/navigation";

const subscribeToHistory = (onStoreChange: () => void): (() => void) =>
  appHistory.subscribe(() => onStoreChange());

const getPathnameSnapshot = () => appHistory.location?.pathname ?? "/";

function getPartyId(pathname: string): string | null {
  const match = pathname.match(/^\/party\/([^/]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function MemberSheetRedirect({
  partyId,
  characterId,
}: {
  partyId: string;
  characterId: string;
}) {
  useEffect(() => {
    void appHistory.replace(buildPartyCharacterPath(partyId, characterId));
  }, [partyId, characterId]);
  return null;
}

export function PartyPage() {
  const pathname = useSyncExternalStore(
    subscribeToHistory,
    getPathnameSnapshot,
    getPathnameSnapshot,
  );
  const partyId = getPartyId(pathname);

  if (!partyId) {
    return <NotFoundPage seoNoIndex />;
  }

  return (
    <PartyManagementView
      partyId={partyId}
      memberRedirect={MemberSheetRedirect}
      notFoundFallback={<NotFoundPage seoNoIndex />}
    />
  );
}
