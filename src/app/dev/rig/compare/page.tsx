import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CompareGrid } from "./CompareGrid";

export const metadata: Metadata = { title: "Compare lighting" };

/** Development-only. */
export default function ComparePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <CompareGrid />;
}
