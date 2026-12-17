import { useQuery } from "@tanstack/react-query";
import type { ApiLocale } from "@/api";
import { getClassDetail, listClassDrafts, listMyClasses } from "@/api/classes";
import { classKeys } from "./classKeys";

export function useMyClasses(locale: ApiLocale) {
  const drafts = useQuery({ queryKey: classKeys.drafts(), queryFn: listClassDrafts, refetchOnMount: "always" });
  const classes = useQuery({
    queryKey: classKeys.mine(locale),
    queryFn: () => listMyClasses(locale),
    refetchOnMount: "always",
  });
  return { classes, drafts };
}

function classDetailQuery(id: number, locale: ApiLocale) {
  return {
    queryKey: classKeys.detail(id, locale),
    queryFn: () => getClassDetail(id, locale),
  };
}

export function useClassDetail(id: number, locale: ApiLocale) {
  return useQuery(classDetailQuery(id, locale));
}

export function useClassReference(id: number | null, locale: ApiLocale) {
  return useQuery({
    ...classDetailQuery(id ?? 0, locale),
    enabled: id !== null,
    retry: false,
  });
}
