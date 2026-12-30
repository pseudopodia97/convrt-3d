"use client";

import type { ReactNode, RefObject } from "react";

export function Dialog({ dialog, title, onClose, children }: {
  dialog: RefObject<HTMLDialogElement | null>;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label={title}
      className="glass m-auto w-[min(26rem,calc(100vw-1.5rem))] rounded-2xl p-6 text-ivory backdrop:bg-ink/60"
    >
      <h2 className="font-display text-2xl wrap-anywhere">{title}</h2>
      {children}
    </dialog>
  );
}
