"use client";

import Link from "next/link";
import { useViewerStore } from "@/store/useViewerStore";

export function TopBar({ name, detail, embedded }: { name: string; detail: string; embedded?: boolean }) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="glass min-w-0 rounded-2xl px-4 py-3 sm:px-6 sm:py-5 short:py-2">
        <h1 className="font-display text-xl sm:text-3xl short:text-xl">{name}</h1>
        <p className="mt-1 text-sm text-stone short:hidden">{detail}</p>
      </div>
      <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        {!embedded && (
          <Link
            href="/"
            className="glass max-sm:hidden rounded-full px-4 py-2 text-sm transition-colors hover:border-gold/60"
          >
            All projects
          </Link>
        )}
        <button
          type="button"
          onClick={() => useViewerStore.getState().setBooking({ unitId: null })}
          className="champagne px-5 py-2"
        >
          Book a Visit
        </button>
      </div>
    </header>
  );
}
