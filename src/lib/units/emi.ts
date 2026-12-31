export interface Loan {
  /** Share of the price paid up front, in percent. */
  downPaymentPct: number;
  /** Yearly interest, in percent. */
  ratePct: number;
  years: number;
}

export const LOAN_LIMITS = {
  downPaymentPct: { min: 10, max: 90, step: 5 },
  ratePct: { min: 6, max: 14, step: 0.05 },
  years: { min: 1, max: 30, step: 1 },
};
export const DEFAULT_LOAN: Loan = { downPaymentPct: 20, ratePct: 8.5, years: 20 };

/** Equal monthly instalments on a home loan, interest charged monthly. Amounts in rupees. */
export function repayment(priceINR: number, { downPaymentPct, ratePct, years }: Loan) {
  const downPayment = Math.round((priceINR * downPaymentPct) / 100);
  const borrowed = priceINR - downPayment;
  const months = years * 12;
  const rate = ratePct / 1200;
  const exact = rate === 0 ? borrowed / months : (borrowed * rate) / (1 - (1 + rate) ** -months);
  const interest = Math.round(exact * months) - borrowed;
  return { downPayment, borrowed, monthly: Math.round(exact), interest, total: priceINR + interest };
}
