"use client";

import { useEffect, useState } from "react";

/**
 * Lets visitors scroll past an embedded viewer. The scene would otherwise take every scroll and
 * swipe over it, so it waits for a click, and lets go again when they click elsewhere on the page.
 */
export function EmbedGuard() {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const rest = () => setActive(false);
    window.addEventListener("blur", rest);
    return () => window.removeEventListener("blur", rest);
  }, []);
  if (active) return null;
  return (
    <button type="button" onClick={() => setActive(true)} className="group absolute inset-0 z-5 grid cursor-pointer place-items-center">
      <span className="glass rounded-full px-6 py-3 text-sm text-ivory transition-colors group-hover:border-gold/60">Click to explore in 3D</span>
    </button>
  );
}
