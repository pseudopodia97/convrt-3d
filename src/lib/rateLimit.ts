/**
 * Allows `max` calls per key in any `windowMs`. Returns the seconds to wait, or 0 to go ahead.
 * shortcut: counts live in this process, so move them to a shared store when running several.
 */
export function rateLimiter(max: number, windowMs: number) {
  const calls = new Map<string, number[]>();
  return (key: string, now = Date.now()) => {
    for (const [k, times] of calls) if (now - times[times.length - 1] >= windowMs) calls.delete(k);
    const recent = (calls.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) return Math.ceil((recent[0] + windowMs - now) / 1000);
    calls.set(key, [...recent, now]);
    return 0;
  };
}
