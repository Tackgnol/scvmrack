import { useMutation, useQueryClient } from "@tanstack/react-query";
import { classKeys, removeClass } from "@/api/classes";

export function useRemoveClass() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: removeClass,
    onSuccess: () => { void client.invalidateQueries({ queryKey: classKeys.all() }); },
  });
}
