import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { classKeys, getClass, getClassDraft, getMyCreationBan, listClassDrafts, type StoredClassDraft } from "@/api/classes";

export function useDraftForClass(classId: number) {
  return useQuery({
    queryKey: classKeys.drafts(),
    queryFn: listClassDrafts,
    select: (drafts) => drafts.find((draft) => draft.classId === classId),
  });
}

export function useSavedClass(id: number | null | undefined) {
  return useQuery({
    queryKey: classKeys.one(id ?? 0),
    queryFn: () => getClass(id!),
    enabled: id != null,
  });
}

function useDraftVisit(id: number | null) {
  const [opened, setOpened] = useState<StoredClassDraft | null>(null);
  const draft = useQuery({
    queryKey: classKeys.draft(id ?? 0),
    queryFn: () => getClassDraft(id!),
    enabled: (query) => id !== null && !opened && query.state.data === undefined,
    gcTime: 0,
  });
  // The editor owns its initial input even after DELETE evicts the detail before navigation.
  if (id === null && opened) {
    setOpened(null);
  } else if (id !== null && !opened && draft.data) {
    setOpened(draft.data);
  }
  const saved = useSavedClass(id === null ? null : opened?.classId);
  if (id === null) {
    return { kind: "new" } as const;
  }
  if (draft.isLoadingError || saved.isLoadingError) {
    return { kind: "draftError" } as const;
  }
  if (!opened || (opened.classId !== null && !saved.data)) {
    return { kind: "loading" } as const;
  }
  return { kind: "resume", record: opened, savedDraft: saved.data?.draft, refreshFailed: saved.isRefetchError } as const;
}

export function useClassCreatorVisit(id: number | null, draft: number | null) {
  const { isAuthenticated, isLoading } = useAuth();
  const visit = useDraftVisit(isAuthenticated ? draft : null);
  const needsPermission = visit.kind === "new" || (visit.kind === "resume" && visit.record.classId === null);
  const permission = useQuery({
    queryKey: classKeys.creationBan(),
    queryFn: getMyCreationBan,
    enabled: isAuthenticated && id === null && needsPermission,
  });
  if (isLoading) {
    return { kind: "loading" } as const;
  }
  if (!isAuthenticated) {
    return { kind: "login" } as const;
  }
  if (id !== null) {
    return { kind: "edit", id } as const;
  }
  if (!needsPermission) {
    return visit;
  }
  if (permission.error) {
    return { kind: "permissionError" } as const;
  }
  if (!permission.data) {
    return { kind: "loading" } as const;
  }
  return permission.data.banned ? { kind: "banned" } as const : visit;
}
