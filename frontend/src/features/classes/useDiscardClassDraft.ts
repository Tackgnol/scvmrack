import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { classKeys, deleteClassDraft, type StoredClassDraft } from "@/api/classes";
import { clearDraftMirror } from "./internal/draftMirror";

const list = { queryKey: classKeys.drafts(), exact: true };

export async function forgetDraft(client: QueryClient, id: number) {
  clearDraftMirror(id);
  client.removeQueries({ queryKey: classKeys.draft(id), exact: true });
  await client.cancelQueries(list);
  client.setQueryData<StoredClassDraft[]>(list.queryKey, (drafts) => drafts?.filter((draft) => draft.id !== id));
}

export async function deleteDraft(client: QueryClient, id: number) {
  await deleteClassDraft(id);
  await forgetDraft(client, id);
}

export function refreshDrafts(client: QueryClient) {
  return client.invalidateQueries(list, { throwOnError: true });
}

/** Once DELETE commits, a failed list refresh must never repeat the deletion. */
export function useDiscardClassDraft() {
  const client = useQueryClient();
  const [refreshFailed, setRefreshFailed] = useState(false);
  const mutation = useMutation({
    retry: false,
    networkMode: "always",
    mutationFn: async (id: number | undefined) => {
      if (id !== undefined && !refreshFailed) {
        await deleteDraft(client, id);
      }
      try {
        await refreshDrafts(client);
        setRefreshFailed(false);
        return true;
      } catch {
        setRefreshFailed(true);
        return false;
      }
    },
  });
  return { ...mutation, refreshFailed };
}
