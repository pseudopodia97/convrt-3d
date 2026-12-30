import { z } from "zod";

/** What a visitor sends to book a site visit. */
export const leadSchema = z.object({
  slug: z.string().min(1).max(120),
  /** Empty for a general visit. */
  unitId: z.string().max(40),
  name: z.string().trim().min(2, "Enter your name").max(120),
  email: z.email("Enter a valid email address").max(200),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{8,20}$/, "Enter a valid phone number"),
  preferredDate: z.iso.date("Choose a date"),
  notes: z.string().trim().max(1000).default(""),
});
