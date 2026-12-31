"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

export type SaveMessage = { error: boolean; text: string } | null;

/** The way back, and the parts of a project that can be edited. */
export function EditorHeader({ projectId, tab, dirty, villa }: { projectId: string; villa?: boolean; tab: "site" | "plans" | "inventory" | "publish" | "requests"; dirty: boolean }) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const guard = (e: { preventDefault: () => void }) => {
    if (dirty && !window.confirm("Leave without saving your changes?")) e.preventDefault();
  };
  const tabs = [
    { id: "site", label: villa ? "Site and villa" : "Site and tower", href: `/studio/${projectId}` },
    { id: "plans", label: "Floor plans", href: `/studio/${projectId}/plans` },
    { id: "inventory", label: villa ? "Levels and price" : "Inventory", href: `/studio/${projectId}/inventory` },
    { id: "publish", label: "Publish", href: `/studio/${projectId}/publish` },
    { id: "requests", label: "Visit requests", href: `/studio/${projectId}/requests` },
  ];
  return (
    <header className="px-6 pt-6 text-sm text-stone">
      <Link href="/studio" onNavigate={guard} className="inline-flex items-center gap-2 transition-colors hover:text-ivory">
        <ArrowLeft size={16} strokeWidth={1.5} aria-hidden />
        Projects
      </Link>
      <nav aria-label="Project" className="mt-4 flex gap-4 overflow-x-auto overflow-y-hidden border-b whitespace-nowrap border-line">
        {tabs.map(({ id, label, href }) => (
          <Link
            key={id}
            href={href}
            onNavigate={guard}
            aria-current={id === tab ? "page" : undefined}
            className="border-b border-transparent pb-3 transition-colors hover:text-ivory aria-[current]:border-gold aria-[current]:text-ivory"
          >
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

export function SaveBar({ message, dirty, pending, onDiscard }: {
  message: SaveMessage;
  dirty: boolean;
  pending: boolean;
  onDiscard: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line px-6 py-4 text-sm text-stone">
      <p role={message?.error ? "alert" : "status"} className={message?.error ? "text-ivory" : undefined}>
        {message?.text ?? (dirty ? "Unsaved changes" : "")}
      </p>
      <div className="flex shrink-0 items-center gap-4">
        {dirty && (
          <button type="button" disabled={pending} onClick={onDiscard} className="transition-colors hover:text-ivory">
            Discard
          </button>
        )}
        <button type="submit" disabled={pending || !dirty} className="champagne px-5 py-2.5">
          {pending ? "Saving…" : "Save changes"}
        </button>
      </div>
    </div>
  );
}
