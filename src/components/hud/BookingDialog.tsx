"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useViewerStore } from "@/store/useViewerStore";

const field =
  "mt-1 w-full rounded-xl border border-line bg-ink/60 px-3 py-2 text-base text-ivory scheme-dark transition-colors hover:border-gold/60";

function tomorrow() {
  const date = new Date(Date.now() + 864e5);
  return new Date(date.getTime() - date.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
}

/** Site visit request, opened from the top bar or a home's inspector. */
export function BookingDialog({ slug, projectName }: { slug: string; projectName: string }) {
  const booking = useViewerStore((s) => s.booking);
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const { setBooking } = useViewerStore.getState();

  useEffect(() => {
    if (booking) {
      dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    } else dialog.current?.close();
  }, [booking]);

  const closed = () => {
    setBooking(null);
    setStatus("idle");
    setError(null);
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setStatus("sending");
    setError(null);
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, slug, unitId: booking?.unitId ?? "" }),
      });
      if (!response.ok) throw new Error(((await response.json()) as { error: string }).error);
      setStatus("sent");
    } catch (problem) {
      setStatus("idle");
      setError(
        problem instanceof TypeError || problem instanceof SyntaxError
          ? "Your request didn't go through. Check your connection and try again."
          : (problem as Error).message,
      );
    }
  };

  return (
    <dialog
      ref={dialog}
      onClose={closed}
      // Keeps Escape from also stepping back out of the home behind the dialog.
      onKeyDown={(e) => e.stopPropagation()}
      aria-labelledby="booking-title"
      className="glass pointer-events-auto m-auto w-[min(26rem,calc(100vw-1.5rem))] rounded-2xl p-6 text-ivory backdrop:bg-ink/60"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="booking-title" className="font-display text-2xl">
            {status === "sent" ? "Visit requested" : "Book a visit"}
          </h2>
          <p className="mt-1 text-sm text-stone">
            {projectName}
            {booking?.unitId && `, home ${booking.unitId}`}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
          className="-mt-1 -mr-2 rounded-lg p-2 text-stone transition-colors hover:bg-ivory/10 hover:text-ivory"
        >
          <X size={18} strokeWidth={1.5} aria-hidden />
        </button>
      </div>
      {status === "sent" ? (
        <p role="status" className="mt-5 text-base">
          Thank you. The sales team will contact you to confirm the time.
        </p>
      ) : (
        <form onSubmit={submit} className="mt-5 flex flex-col gap-4 text-sm text-stone">
          <label>
            Name
            <input name="name" required minLength={2} maxLength={120} autoComplete="name" className={field} />
          </label>
          <label>
            Phone
            <input name="phone" type="tel" required autoComplete="tel" className={field} />
          </label>
          <label>
            Email
            <input name="email" type="email" required autoComplete="email" className={field} />
          </label>
          <label>
            Preferred date
            <input name="preferredDate" type="date" required min={tomorrow()} className={field} />
          </label>
          <label>
            Anything we should know? (optional)
            <textarea name="notes" rows={2} maxLength={1000} className={field} />
          </label>
          {error && (
            <p role="alert" className="text-ivory">
              {error}
            </p>
          )}
          <button type="submit" disabled={status === "sending"} className="champagne w-full justify-center py-3">
            {status === "sending" ? "Sending…" : "Request visit"}
          </button>
        </form>
      )}
    </dialog>
  );
}
