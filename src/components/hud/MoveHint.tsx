"use client";

import { useEffect, useState } from "react";

/** Says how to move the view, until the visitor has done it once. */
export function MoveHint() {
  const [known, setKnown] = useState(false);
  useEffect(() => {
    const learn = (e: PointerEvent) => {
      if (!(e.target instanceof HTMLCanvasElement)) return;
      const moving = (e.buttons & 2) !== 0 || (e.shiftKey && e.buttons === 1);
      if (moving) setKnown(true);
    };
    window.addEventListener("pointermove", learn);
    return () => window.removeEventListener("pointermove", learn);
  }, []);
  if (known) return null;
  return (
    <p className="glass rounded-full px-4 py-2 text-sm pointer-coarse:hidden max-sm:hidden short:hidden">
      Drag to turn, Shift-drag or right-drag to move, scroll to zoom
    </p>
  );
}
