import { expect, test } from "vitest";
import { repayment } from "./emi";

test("matches a published example: 50 lakh at 8.5% over 20 years", () => {
  const r = repayment(5_000_000, { downPaymentPct: 0, ratePct: 8.5, years: 20 });
  expect(r.monthly).toBe(43_391);
  expect(r.total).toBe(5_000_000 + r.interest);
});

test("takes off the down payment, and copes with no interest", () => {
  const r = repayment(1_200_000, { downPaymentPct: 50, ratePct: 0, years: 5 });
  expect(r).toEqual({ downPayment: 600_000, borrowed: 600_000, monthly: 10_000, interest: 0, total: 1_200_000 });
});
