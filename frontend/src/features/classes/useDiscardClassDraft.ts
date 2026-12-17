import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { getApiErrorCode, getApiErrorStatus } from "@/utils/errorUtils";
import { deleteClassDraft, type StoredClassDraft } from "@/api/classes";
import { classKeys } from "./classKeys";
import { clearDraftMirror } from "./internal/draftMirror";

const list = { queryKey: classKeys.drafts(), exact: true };

export async function forgetDraft(client: QueryClient, id: number) {
  clearDraftMirror(id);
  client.removeQueries({ queryKey: classKeys.draft(id), exact: true });
  await client.cancelQueries(list);
  client.setQueryData<StoredClassDraft[]>(list.queryKey, (drafts) => drafts?.filter((draft) => draft.id !== id));
}

export async function deleteDraft(client: QueryClient, id: number) {
  try {
    await deleteClassDraft(id);
  } catch (error) {
    if (getApiErrorStatus(error) !== 404 || getApiErrorCode(error) !== "DRAFT_NOT_FOUND") {
      throw error;
    }
  }
  await forgetDraft(client, id);
}

export function refreshDrafts(client: QueryClient) {
  return client.invalidateQueries(list, { throwOnError: true });
}

type DiscardAction = { id: number; onCommitted?: () => void } | "refresh";

/** Once DELETE commits, a failed list refresh must never repeat the deletion. */
export function useDiscardClassDraft() {
  const client = useQueryClient();
  const mutation = useMutation({
    retry: false,
    networkMode: "always",
    mutationFn: async (action: DiscardAction) => {
      if (action !== "refresh") {
        await deleteDraft(client, action.id);
        action.onCommitted?.();
      }
      try {
        await refreshDrafts(client);
        return true;
      } catch {
        return false;
      }
    },
  });
  return {
    discard: (id: number, onCommitted?: () => void) => mutation.mutateAsync({ id, onCommitted }),
    retryRefresh: () => mutation.mutateAsync("refresh"),
    dismiss: mutation.reset,
    refreshFailed: mutation.data === false || (mutation.isPending && mutation.variables === "refresh"),
    isPending: mutation.isPending,
    error: mutation.error,
  };
}
