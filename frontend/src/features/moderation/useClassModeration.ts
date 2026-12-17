import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { disputeClassDecision } from "@/api/classes";
import { banClassCreation, getCreationBan, unbanClassCreation } from "@/api/moderation";
import { moderationKeys } from "./moderationKeys";

export function useClassDispute() {
  const client = useQueryClient();
  return useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: disputeClassDecision,
    onSuccess: () => { void client.invalidateQueries({ queryKey: moderationKeys.reports }); },
  });
}

export function useCreationBan(userId: string) {
  const client = useQueryClient();
  const lookup = useQuery({
    queryKey: moderationKeys.creationBan(userId),
    queryFn: () => getCreationBan(userId),
    enabled: userId.length > 0,
    retry: false,
  });
  const decision = useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: ({ id, active, reason }: { id: string; active: boolean; reason: string }) =>
      active ? banClassCreation(id, reason) : unbanClassCreation(id, reason),
    onSuccess: (_, { id }) => {
      void client.invalidateQueries({ queryKey: moderationKeys.creationBan(id), exact: true });
    },
  });
  return { lookup, decision };
}
