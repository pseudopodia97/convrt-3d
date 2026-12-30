"use client";

import { useEffect, useState } from "react";

export function CopyButton({ text, label, describe, className }: { text: string; label: string; describe?: string; className: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [state]);
  // Browsers only allow this on https and on this computer.
  const copy = () => (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => setState("copied"), () => setState("failed"));
  return (
    <>
      <button type="button" aria-label={describe} onClick={() => void copy()} className={className}>
        {{ idle: label, copied: "Copied", failed: "Couldn't copy" }[state]}
      </button>
      <span role="status" className="sr-only">{state === "copied" ? "Copied" : ""}</span>
    </>
  );
}
