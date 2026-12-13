"use client";

import { useLayoutEffect, type ReactNode, type RefObject } from "react";
import { Icon, Modal } from "@gravity-ui/uikit";
import { Xmark } from "@gravity-ui/icons";

// The page element that opened the current dialog. It is kept when one dialog
// hands over to another (settings → reset), because the first one disappears.
let opener: HTMLElement | null = null;

function rememberOpener() {
  const active = document.activeElement;
  if (active instanceof HTMLElement && !active.closest(".service-dialog"))
    opener = active;
}

// Modal starts managing focus only after its opening transition. A click and
// Escape within that time would leave keyboard focus on an empty page.
function returnLostFocus() {
  if (document.activeElement === document.body && opener?.isConnected)
    opener.focus();
}

export function AppDialog({
  open,
  onClose,
  label,
  closeLabel = "Закрыть",
  className = "",
  reduced,
  initialFocus,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  closeLabel?: string;
  className?: string;
  reduced: boolean;
  initialFocus?: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  useLayoutEffect(() => {
    if (open) rememberOpener();
  }, [open]);
  return (
    <Modal
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
      className="service-dialog"
      contentClassName={`app-modal ${className}`}
      aria-label={label}
      contentOverflow="auto"
      disableTransition={reduced}
      initialFocus={initialFocus}
      onTransitionOutComplete={returnLostFocus}
    >
      <button className="close-modal" onClick={onClose} aria-label={closeLabel}>
        <Icon data={Xmark} size={18} />
      </button>
      {children}
    </Modal>
  );
}
