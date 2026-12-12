"use client";

import type { ReactNode, RefObject } from "react";
import { Icon, Modal } from "@gravity-ui/uikit";
import { Xmark } from "@gravity-ui/icons";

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
    >
      <button className="close-modal" onClick={onClose} aria-label={closeLabel}>
        <Icon data={Xmark} size={20} />
      </button>
      {children}
    </Modal>
  );
}
