import { discardObrSession } from "@/auth/discardObrSession";
import {
  tabSessionSnapshot,
  confirmTabSession,
  isTabSessionUnverified,
  subscribeTabSession,
} from "@/utils/tabSession";
import { authKeys } from "@/api";
import { signOut } from "@/auth";
import { obrAuthClient } from "@/auth/obrAuthClient";
import { useAuth } from "@/hooks/useAuth";
import {
  receiveObrSessionTab,
  type ObrTabTransfer,
} from "@tackgnol/rpgtools-shared-auth/client";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

export function useObrOpen(canOpen: boolean, onOpened: () => Promise<void>) {
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const { isAnonymous, isLoading, user } = useAuth({
    bootstrapAnonymous: false,
  });
  const queryClient = useQueryClient();
  const started = useRef(false);
  const [failure, setFailure] = useState(() => !canOpen);
  const [incoming, setIncoming] = useState<ObrTabTransfer | null>(null);
  const [switching, setSwitching] = useState(false);
  const unverified = useSyncExternalStore(
    subscribeTabSession,
    isTabSessionUnverified,
    () => false,
  );
  const open = useCallback(
    async (transfer: ObrTabTransfer) => {
      const previousToken = tabSessionSnapshot();
      let redeemed = false;
      try {
        await obrAuthClient.redeemObrExchangeToken(
          transfer.token,
          transfer.recipientSecret,
        );
        redeemed = true;
        const session = await obrAuthClient.getSession();
        if (session.user?.id !== transfer.user.id) {
          throw new Error("transfer-identity-mismatch");
        }
      } catch (error) {
        if (redeemed || tabSessionSnapshot() !== previousToken) {
          await discardObrSession(queryClient);
        }
        throw error;
      }
      confirmTabSession();
      await queryClient.invalidateQueries({ queryKey: authKeys.session() });
      if (active.current) {
        await onOpened();
      }
    },
    [queryClient, onOpened],
  );

  useEffect(() => {
    if (started.current || isLoading) {
      return;
    }
    started.current = true;
    if (!canOpen) {
      return;
    }
    void receiveObrSessionTab()
      .then(async (transfer) => {
        if (!active.current) {
          return;
        }
        if (user && !isAnonymous && user.id !== transfer.user.id) {
          setIncoming(transfer);
        } else {
          await open(transfer);
        }
      })
      .catch(() => setFailure(true));
  }, [isAnonymous, isLoading, open, user, canOpen]);

  async function switchAccount() {
    if (!incoming || switching) {
      return;
    }
    setSwitching(true);
    try {
      await signOut();
      await open(incoming);
    } catch {
      setFailure(true);
      setIncoming(null);
    }
    setSwitching(false);
  }

  async function retrySignOut() {
    setSwitching(true);
    try {
      await discardObrSession(queryClient);
    } catch {
      setFailure(true);
    } finally {
      setSwitching(false);
    }
  }

  function cancel() {
    setIncoming(null);
    setFailure(true);
  }

  return {
    failure,
    switching,
    unverified,
    incomingUser: incoming?.user,
    switchAccount,
    cancel,
    retrySignOut,
  };
}
