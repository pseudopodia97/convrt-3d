"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { DEFAULT_LOAN, type Loan } from "@/lib/units/emi";
import { useViewerStore } from "@/store/useViewerStore";
import type { UnitInstance } from "@/types/project";
import { EmiCalculator } from "./EmiCalculator";

const field =
  "mt-1 w-full rounded-xl border border-line bg-ink/60 px-3 py-2 text-base text-ivory scheme-dark transition-colors hover:border-gold/60";

function tomorrow() {
  const date = new Date(Date.now() + 864e5);
  return new Date(date.getTime() - date.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
}

/** Site visit request, opened from the top bar or a home's inspector. */
export function BookingDialog({ slug, projectName, units }: {
  slug: string;
  projectName: string;
  units: UnitInstance[];
}) {
  const booking = useViewerStore((s) => s.booking);
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  /** Null until the visitor moves a slider: untouched defaults say nothing about their budget. */
  const [loan, setLoan] = useState<Loan | null>(null);
  const unit = units.find((u) => u.unitId === booking?.unitId);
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
    setLoan(null);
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
        body: JSON.stringify({ ...values, slug, unitId: booking?.unitId ?? "", ...(unit && loan && { loan }) }),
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
      className={`glass pointer-events-auto m-auto rounded-2xl p-6 text-ivory backdrop:bg-ink/60 ${unit && status !== "sent" ? "w-[min(52rem,calc(100vw-1.5rem))]" : "w-[min(26rem,calc(100vw-1.5rem))]"}`}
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
        <div className={unit ? "mt-5 grid gap-8 md:grid-cols-2" : "mt-5"}>
          <form onSubmit={submit} className="flex flex-col gap-4 text-sm text-stone">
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
            {loan && <p>Your loan estimate will be sent with this request.</p>}
            <button type="submit" disabled={status === "sending"} className="champagne w-full justify-center py-3">
              {status === "sending" ? "Sending…" : "Request visit"}
            </button>
          </form>
          {unit && <EmiCalculator price={unit.priceINR} loan={loan ?? DEFAULT_LOAN} onChange={setLoan} />}
        </div>
      )}
    </dialog>
  );
}
