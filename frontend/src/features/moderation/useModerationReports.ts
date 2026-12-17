import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  dismissModerationReport,
  listOpenModerationReports,
  listModerationLog,
  removeModerationContent,
  restoreModerationReport,
  takeDownModerationReport,
  type ModerationGround,
} from "@/api/moderation";
import { moderationKeys } from "./moderationKeys";

export type Decision = "dismiss" | "takeDown" | "removeContent" | "restore";

const DECISIONS: Record<Decision, (id: string, reason: string, ground: ModerationGround) => Promise<unknown>> = {
  dismiss: (id, reason) => dismissModerationReport(id, reason),
  takeDown: takeDownModerationReport,
  removeContent: removeModerationContent,
  restore: (id, reason) => restoreModerationReport(id, reason),
};

export function useModerationReports() {
  const queryClient = useQueryClient();
  const reports = useQuery({
    queryKey: moderationKeys.reports,
    queryFn: listOpenModerationReports,
    retry: false,
  });
  const decide = useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: ({ action, id, reason, ground }: { action: Decision; id: string; reason: string; ground: ModerationGround }) =>
      DECISIONS[action](id, reason, ground),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: moderationKeys.reports });
      void queryClient.invalidateQueries({ queryKey: moderationKeys.log });
    },
  });
  return { reports, decide };
}

export function useModerationLog() {
  return useQuery({ queryKey: moderationKeys.log, queryFn: listModerationLog });
}
