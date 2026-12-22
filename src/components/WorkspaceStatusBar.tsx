import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const WORKSPACE_STATUSBAR_SLOT_ID = "workspace-statusbar-slot";

export function WorkspaceStatusBar({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setSlot(document.getElementById(WORKSPACE_STATUSBAR_SLOT_ID));
  }, []);

  return slot ? createPortal(children, slot) : null;
}
