import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { publishClass, removeClass, restoreClass, saveClass, testRollClass, unpublishClass, type SavedClassWithRefs, type StoredClassDraft } from "@/api/classes";
import { classKeys } from "./classKeys";
import { refreshClassPools } from "@/features/classPool/refreshClassPools";
import { currentOwner } from "@/auth/sessionOwner";

/** Schedule localized reads after a confirmed write. A refresh failure must never replay it. */
function refreshCatalog(client: QueryClient, id: number) {
  void client.invalidateQueries({ queryKey: classKeys.lists() });
  void client.invalidateQueries({ queryKey: classKeys.details(id) });
  void refreshClassPools(client);
}

function useClassChange<T>(
  change: (id: number) => Promise<T>,
  updateEditor?: (client: QueryClient, id: number, result: T) => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onMutate: () => currentOwner(client),
    retry: false,
    networkMode: "always",
    onSuccess: (result, id, owner) => {
      if (currentOwner(client) !== owner) {
        return;
      }
      updateEditor?.(client, id, result);
      refreshCatalog(client, id);
    },
  });
}

export function usePublishClass() {
  return useClassChange(publishClass);
}

export function useUnpublishClass() {
  return useClassChange(unpublishClass);
}

function refreshEditor(client: QueryClient, id: number) {
  void client.invalidateQueries({ queryKey: classKeys.one(id), exact: true });
}

export function useRestoreClass() {
  return useClassChange(restoreClass, refreshEditor);
}

/** Mirror ON DELETE SET NULL even if the draft list cannot refresh. */
function detachClassDraft(client: QueryClient, classId: number) {
  const list = { queryKey: classKeys.drafts(), exact: true };
  void client.cancelQueries(list);
  client.setQueryData<StoredClassDraft[]>(list.queryKey, drafts =>
    drafts?.map(draft => draft.classId === classId ? { ...draft, classId: null } : draft),
  );
  void client.invalidateQueries(list);
}

export function useRemoveClass() {
  return useClassChange(removeClass, (client, id, { archived }) => {
    if (archived) {
      refreshEditor(client, id);
    } else {
      client.removeQueries({ queryKey: classKeys.one(id), exact: true });
      client.removeQueries({ queryKey: classKeys.details(id) });
      detachClassDraft(client, id);
    }
  });
}

type SaveInput = Parameters<typeof saveClass>[0] & { revision: number };

/** Reconcile the returned version before navigation. The autosave owner consumes the draft. */
export function useSaveClass(
  onSaved: (result: SavedClassWithRefs, input: SaveInput) => void,
  onError: (error: unknown) => void,
) {
  const client = useQueryClient();
  return useMutation({
    retry: false,
    networkMode: "always",
    onMutate: () => currentOwner(client),
    mutationFn: ({ id, draft, draftId }: SaveInput) => saveClass({ id, draft, draftId }),
    onSuccess: (result, input, owner) => {
      if (currentOwner(client) !== owner) {
        return;
      }
      const key = classKeys.one(result.id);
      void client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, result);
      if (input.id !== null && input.id !== result.id) {
        void client.invalidateQueries({ queryKey: classKeys.details(input.id) });
      }
      refreshCatalog(client, result.id);
      onSaved(result, input);
    },
    onError: (error, _, owner) => {
      if (currentOwner(client) === owner) {
        onError(error);
      }
    },
  });
}

export function useTestRollClass() {
  return useMutation({
    networkMode: "always",
    mutationFn: async ({ revision, ...input }: Parameters<typeof testRollClass>[0] & { revision: number }) => ({
      scvm: await testRollClass(input),
      revision,
    }),
  });
}
