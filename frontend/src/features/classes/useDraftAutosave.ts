import { currentOwner } from "./internal/currentOwner";
import {
  createClassDraft,
  getClassDraft,
  updateClassDraft,
  type ClassDraft,
  type StoredClassDraft,
} from "@/api/classes";
import { useQueryClient } from "@tanstack/react-query";
import { getApiErrorCode, getApiErrorStatus } from "@/utils/errorUtils";
import { useCallback, useEffect, useRef, useState } from "react";
import { clearDraftMirror, readDraftMirror, writeDraftMirror } from "./internal/draftMirror";
import { deleteDraft, forgetDraft, refreshDrafts, useDiscardClassDraft } from "./useDiscardClassDraft";

export function useDraftMirror(record: StoredClassDraft | null) {
  const [mirror] = useState(() => record ? readDraftMirror(record.id, record.revision) : null);
  return mirror;
}

export type DraftSaveState = "idle" | "saving" | "saved" | "offline" | "conflict" | "banned" | "limit" | "unsaved";

type UseDraftAutosaveInput = {
  classId: number | null;
  draft: ClassDraft;
  revision: number;
  initialDraft: StoredClassDraft | null;
  replaceDraft: (draft: ClassDraft) => void;
};

const RETRY_MS = 5_000;

const isClientError = (error: unknown) => {
  const status = getApiErrorStatus(error);
  return status !== undefined && status >= 400 && status < 500;
};

type PersistAttempt =
  | { saved: StoredClassDraft; error: null }
  | { saved: null; error: unknown };

async function requestPersist(
  previous: StoredClassDraft | null,
  classId: number | null,
  draft: ClassDraft,
  force: boolean,
): Promise<PersistAttempt> {
  try {
    const saved = previous
      ? await updateClassDraft({ id: previous.id, draft, revision: previous.revision, force })
      : await createClassDraft({ classId, draft });
    return { saved, error: null };
  } catch (error) {
    return { saved: null, error };
  }
}
/** Keeps a private server draft in sync after an idle second, retrying while offline. */
export function useDraftAutosave({ classId, draft, revision, initialDraft, replaceDraft }: UseDraftAutosaveInput) {
  const queryClient = useQueryClient();
  const [owner] = useState(() => currentOwner(queryClient));
  const removal = useDiscardClassDraft();
  const [discardPending, setDiscardPending] = useState(false);
  const [record, setRecord] = useState<StoredClassDraft | null>(initialDraft);
  const [state, setState] = useState<DraftSaveState>(initialDraft ? "saved" : "idle");
  const latest = useRef({ draft, revision });
  const recordRef = useRef(record);
  const saving = useRef(false);
  const pendingWrite = useRef<Promise<PersistAttempt> | null>(null);
  const discarding = useRef(false);
  const deferredSave = useRef(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const replaceDraftRef = useRef(replaceDraft);
  const conflict = useRef(false);
  // revision the class was last saved at; nothing to autosave until the GM edits again
  const completedRevision = useRef<number | null>(null);
  // last editor revision the server holds; a re-render after a save must not write it again
  const savedRevision = useRef(0);
  const refusedRevision = useRef<number | null>(null);
  const forcedRevision = useRef<number | null>(null);

  useEffect(() => {
    latest.current = { draft, revision };
  }, [draft, revision]);
  useEffect(() => {
    recordRef.current = record;
  }, [record]);
  useEffect(() => {
    replaceDraftRef.current = replaceDraft;
  }, [replaceDraft]);
  const persist = useCallback(async () => {
    if (discarding.current) {
      deferredSave.current = true;
      return;
    }
    if (saving.current || latest.current.revision === 0 || conflict.current) {
      return;
    }
    if (completedRevision.current !== null && latest.current.revision <= completedRevision.current) {
      return;
    }
    if (latest.current.revision === savedRevision.current || latest.current.revision === refusedRevision.current) {
      return;
    }
    if (owner !== currentOwner(queryClient)) {
      const current = recordRef.current;
      if (current) {
        writeDraftMirror(current.id, current.revision, latest.current.draft);
      }
      return;
    }
    saving.current = true;
    setState("saving");
    const snapshot = latest.current;
    const force = snapshot.revision === forcedRevision.current;
    const previous = recordRef.current;
    const write = requestPersist(previous, classId, snapshot.draft, force);
    pendingWrite.current = write;
    const result = await write;
    pendingWrite.current = null;
    if (completedRevision.current !== null && completedRevision.current >= snapshot.revision) {
      // A save or discard finished during this write; ignore the obsolete revision.
      if (result.saved && !previous && owner === currentOwner(queryClient)) {
        await deleteDraft(queryClient, result.saved.id).then(() => refreshDrafts(queryClient)).catch(() => undefined);
      }
      saving.current = false;
      setState("idle");
      return;
    }
    // A flush may settle after logout unmounts the editor. Its effects can no longer preserve the edit.
    if (!result.saved && previous) {
      writeDraftMirror(previous.id, previous.revision, latest.current.draft);
    }
    if (result.saved || isClientError(result.error)) {
      forcedRevision.current = null;
    }
    if (!result.saved && isClientError(result.error)) {
      refusedRevision.current = snapshot.revision;
    }
    if (result.saved) {
      if (!discarding.current && latest.current.revision === snapshot.revision) {
        clearDraftMirror(result.saved.id);
      }
      savedRevision.current = snapshot.revision;
      recordRef.current = result.saved;
      setRecord(result.saved);
      setState("saved");
    } else if (getApiErrorCode(result.error) === "DRAFT_STALE") {
      conflict.current = true;
      setState("conflict");
    } else if (getApiErrorCode(result.error) === "CLASS_CREATION_BANNED") {
      setState("banned");
    } else if (getApiErrorCode(result.error) === "DRAFT_LIMIT_REACHED") {
      setState("limit");
    } else if (isClientError(result.error)) {
      // Retrying a refused request (including a 429) can't succeed; the next edit tries again.
      setState("unsaved");
    } else {
      setState("offline");
      setRetryAttempt((attempt) => attempt + 1);
    }
    saving.current = false;
    if (latest.current.revision !== snapshot.revision && !conflict.current) {
      void persist();
    }
  }, [classId, owner, queryClient]);

  useEffect(() => {
    if (revision === 0 || (completedRevision.current !== null && revision <= completedRevision.current)) {
      return;
    }
    const timer = window.setTimeout(() => void persist(), 1_000);
    return () => window.clearTimeout(timer);
  }, [draft, persist, revision]);

  // While a save keeps failing (a refused or expired session, or offline) the last edit also lives in this browser, so it survives a sign-in.
  useEffect(() => {
    if (!record) {
      return;
    }
    if (state === "unsaved" || state === "offline" || state === "conflict") {
      writeDraftMirror(record.id, record.revision, draft);
    }
  }, [draft, record, state]);

  useEffect(() => {
    if (state !== "offline") {
      return;
    }
    const timer = window.setTimeout(() => void persist(), RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [persist, retryAttempt, state]);

  useEffect(() => () => {
    if (discarding.current || (completedRevision.current !== null && latest.current.revision <= completedRevision.current)) {
      return;
    }
    // Refresh after the flush settles, without reopening the editor's own draft prompt.
    void persist().then(function refreshDraftList(): Promise<void> {
      const pending = pendingWrite.current;
      if (pending) {
        return pending.then(refreshDraftList);
      }
      if (owner !== currentOwner(queryClient)) {
        return Promise.resolve();
      }
      return refreshDrafts(queryClient).catch(() => undefined);
    });
  }, [owner, persist, queryClient]);

  const loadNewer = useCallback(async () => {
    if (!recordRef.current) {
      return;
    }
    const newer = await getClassDraft(recordRef.current.id);
    clearDraftMirror(newer.id);
    savedRevision.current = latest.current.revision;
    recordRef.current = newer;
    setRecord(newer);
    replaceDraftRef.current(newer.draft);
    conflict.current = false;
    setState("saved");
  }, []);

  const keepMine = useCallback(async () => {
    conflict.current = false;
    refusedRevision.current = null;
    forcedRevision.current = latest.current.revision;
    await persist();
  }, [persist]);

  const discard = async (onCommitted?: () => void) => {
    if (discarding.current) {
      return false;
    }
    discarding.current = true;
    setDiscardPending(true);
    try {
      // persist owns the returned ID and revision, including a late first POST.
      const pending = await pendingWrite.current;
      if (pending && !pending.saved && (isClientError(pending.error) || !recordRef.current)) {
        throw pending.error;
      }
      if (owner !== currentOwner(queryClient)) {
        return false;
      }
      if (conflict.current) {
        throw new Error("Resolve the draft conflict before discarding");
      }
      const commit = () => {
        completedRevision.current = latest.current.revision;
        recordRef.current = null;
        setRecord(null);
        setState("idle");
        onCommitted?.();
      };
      if (!recordRef.current) {
        commit();
        return true;
      }
      return await removal.discard(recordRef.current.id, commit);
    } catch (error) {
      const current = recordRef.current;
      if (current && latest.current.revision > savedRevision.current) {
        writeDraftMirror(current.id, current.revision, latest.current.draft);
      }
      throw error;
    } finally {
      discarding.current = false;
      setDiscardPending(false);
      if (deferredSave.current) {
        deferredSave.current = false;
        void persist();
      }
    }
  };

  /**
   * Forgets the draft after a save. The server discarded `discardedId` with the save; a record
   * the save didn't name (its first autosave was still in flight) is deleted here.
   */
  const complete = useCallback((discardedId?: number) => {
    completedRevision.current = latest.current.revision;
    const leftover = recordRef.current;
    if (leftover) {
      const cleanup = leftover.id === discardedId
        ? forgetDraft(queryClient, leftover.id)
        : deleteDraft(queryClient, leftover.id);
      void cleanup.then(() => refreshDrafts(queryClient)).catch(() => undefined);
    }
    recordRef.current = null;
    setRecord(null);
    setState("idle");
  }, [queryClient]);

  return {
    state, record, persist, loadNewer, keepMine, discard, complete,
    discardPending: discardPending || removal.isPending,
    refreshFailed: removal.refreshFailed,
    retryRefresh: removal.retryRefresh,
    dismiss: removal.dismiss,
  };
}
