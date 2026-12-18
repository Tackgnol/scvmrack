import { useEffect } from "react";
import { registerScvmContextMenu } from "./contextMenu";

// OBR owns the registrations for the lifetime of this iframe. A panel
// remount must not register the same actions twice.
let registered = false;

export function useObrContextMenu() {
  useEffect(() => {
    if (!registered) {
      registerScvmContextMenu();
      registered = true;
    }
  }, []);
}
