import { useQuery } from "@tanstack/react-query";
import type { ApiLocale } from "@/api";
import { classKeys, getClassDetail, listClassDrafts, listMyClasses } from "@/api/classes";

export function useMyClasses(locale: ApiLocale) {
  const drafts = useQuery({ queryKey: classKeys.drafts(), queryFn: listClassDrafts, refetchOnMount: "always" });
  const classes = useQuery({
    queryKey: classKeys.mine(locale),
    queryFn: () => listMyClasses(locale),
    refetchOnMount: "always",
  });
  return { classes, drafts };
}

export function useClassDetail(id: number, locale: ApiLocale) {
  return useQuery({
    queryKey: classKeys.detail(id, locale),
    queryFn: () => getClassDetail(id, locale),
  });
}
