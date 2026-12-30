import "server-only";
import { notFound } from "next/navigation";

/**
 * There is no login yet, so a production build keeps the studio shut unless STUDIO_ENABLED=1.
 * Set that only where strangers can't reach the site.
 */
export const studioOpen = () => process.env.NODE_ENV !== "production" || process.env.STUDIO_ENABLED === "1";

/** Call first in every studio page and server action. */
export function requireStudio() {
  if (!studioOpen()) notFound();
}
