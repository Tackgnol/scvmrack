import { authKeys } from "@/api";
import { obrAuthClient } from "@/auth/obrAuthClient";
import {
  completeObrAuthHandoff,
  RpgToolsAuthClientError,
} from "@tackgnol/rpgtools-shared-auth/client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

type ObrApprovalState =
  | { status: "ready" | "approving" | "cancelling" | "finished" | "cancelled" }
  | { status: "failed"; message: string };

export function useObrApproval(handoffId: string | null) {
  const { t } = useTranslation();
  const [state, setState] = useState<ObrApprovalState>({ status: "ready" });
  const busy = state.status === "approving" || state.status === "cancelling";
  const finished = state.status === "finished";
  const cancelled = state.status === "cancelled";
  const approvalQuery = useQuery({
    queryKey: authKeys.obrHandoff(handoffId),
    queryFn: () => {
      if (!handoffId) {
        throw new Error("missing-handoff");
      }
      return obrAuthClient.inspectObrHandoff(handoffId);
    },
    enabled: Boolean(handoffId) && !finished && !cancelled,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const approval = approvalQuery.data;
  const failure =
    (state.status === "failed"
      ? state.message
      : cancelled
        ? t("obr.auth.cancelled")
        : null) ??
    (!handoffId || approvalQuery.isError ? t("obr.auth.unavailable") : null);

  async function approve(code: string) {
    if (!handoffId || !approval || busy || finished || cancelled) {
      return;
    }
    setState({ status: "approving" });
    try {
      await completeObrAuthHandoff(obrAuthClient, {
        handoffId,
        code,
        expectedUserId: approval.user.id,
      });
      setState({ status: "finished" });
    } catch (error) {
      setState({
        status: "failed",
        message: t(
          error instanceof RpgToolsAuthClientError && error.status === 400
            ? "obr.auth.codeMismatch"
            : "obr.auth.unavailable",
        ),
      });
    }
  }

  async function cancel() {
    if (!handoffId || busy) {
      return;
    }
    setState({ status: "cancelling" });
    try {
      await obrAuthClient.rejectObrHandoff(handoffId);
      setState({ status: "cancelled" });
    } catch {
      setState({ status: "failed", message: t("obr.auth.unavailable") });
    }
  }

  return {
    busy,
    finished,
    failure,
    approval: !approvalQuery.isError && !cancelled ? approval : undefined,
    approve,
    cancel,
  };
}
