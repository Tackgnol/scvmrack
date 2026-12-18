import { useCallback, useSyncExternalStore } from "react";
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

export function PartyPage() {
  const pathname = useSyncExternalStore(
    subscribeToHistory,
    getPathnameSnapshot,
    getPathnameSnapshot,
  );
  const partyId = getPartyId(pathname);

  const handleOpenMemberSheet = useCallback(
    (targetPartyId: string, characterId: string) => {
      void appHistory.replace(
        buildPartyCharacterPath(targetPartyId, characterId),
      );
    },
    [],
  );

  if (!partyId) {
    return <NotFoundPage seoNoIndex />;
  }

  return (
    <PartyManagementView
      partyId={partyId}
      onOpenMemberSheet={handleOpenMemberSheet}
      notFoundFallback={<NotFoundPage seoNoIndex />}
    />
  );
}
