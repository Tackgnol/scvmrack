import createClient from "openapi-fetch";
import type { paths } from "@/api/schema";
import { unwrapApiResult } from "@/api/clientResult";

type EquipmentPath = paths["/api/equipment/{itemType}/{id}"]["get"]["parameters"]["path"];

// The public catalog needs neither session headers nor a retry on an auth failure.
const catalog = createClient<paths>({
  baseUrl: import.meta.env.VITE_BACKEND_URL || window.location.origin,
  fetch: (request) => globalThis.fetch(request),
});

/** A stale ID is resolved by the server using the optional catalog key in this same request. */
export function fetchEquipmentItem({ itemType, id, key }: EquipmentPath & { key?: string }) {
  return unwrapApiResult(
    catalog.GET("/api/equipment/{itemType}/{id}", {
      params: {
        path: { itemType, id },
        query: key ? { key } : undefined,
      },
    }),
    "Failed to fetch the equipment item",
    { requireData: true },
  );
}
