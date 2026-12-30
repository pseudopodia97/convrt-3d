"use client";

import { LOAN_LIMITS, repayment, type Loan } from "@/lib/units/emi";
import { formatPrice } from "@/lib/units/filterUnits";

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** Estimates the monthly payment on a home from three sliders. */
export function EmiCalculator({ price, loan, onChange }: {
  price: number;
  loan: Loan;
  onChange: (loan: Loan) => void;
}) {
  const { downPayment, borrowed, monthly, interest, total } = repayment(price, loan);
  const sliders: { key: keyof Loan; label: string; value: string }[] = [
    { key: "downPaymentPct", label: "Down payment", value: `${loan.downPaymentPct}%, ${formatPrice(downPayment)}` },
    { key: "ratePct", label: "Interest rate", value: `${loan.ratePct.toFixed(2)}% a year` },
    { key: "years", label: "Loan length", value: `${loan.years} ${loan.years === 1 ? "year" : "years"}` },
  ];
  const totals = [
    ["Loan amount", borrowed],
    ["Total interest", interest],
    ["Total cost", total],
  ] as const;
  return (
    <section aria-labelledby="emi-title" className="text-sm text-stone">
      <h3 id="emi-title">Estimated monthly payment (EMI)</h3>
      <output className="mt-1 block font-display text-3xl text-ivory tabular-nums">{rupees.format(monthly)}</output>
      <p className="mt-1">On a price of {formatPrice(price)}</p>
      <div className="mt-5 flex flex-col gap-4">
        {sliders.map(({ key, label, value }) => (
          <label key={key} className="block">
            <span className="flex justify-between gap-3">
              {label}
              <span className="text-ivory tabular-nums">{value}</span>
            </span>
            <input
              type="range"
              {...LOAN_LIMITS[key]}
              value={loan[key]}
              aria-valuetext={value}
              onChange={(e) => onChange({ ...loan, [key]: Number(e.target.value) })}
              className="mt-2 block h-5 w-full accent-gold"
            />
          </label>
        ))}
      </div>
      <dl className="mt-5 divide-y divide-line border-y border-line">
        {totals.map(([label, amount]) => (
          <div key={label} className="flex justify-between gap-3 py-2.5">
            <dt>{label}</dt>
            <dd className="text-ivory tabular-nums">{formatPrice(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs">
        An estimate, not a loan offer. Leaves out stamp duty, registration, taxes and bank fees.
      </p>
    </section>
  );
}
