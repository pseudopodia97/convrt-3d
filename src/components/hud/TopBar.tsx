import Link from "next/link";

export function TopBar({ name, detail }: { name: string; detail: string }) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="glass min-w-0 rounded-2xl px-4 py-3 sm:px-6 sm:py-5">
        <h1 className="font-display text-xl sm:text-3xl">{name}</h1>
        <p className="mt-1 text-sm text-stone">{detail}</p>
      </div>
      <Link
        href="/"
        className="glass pointer-events-auto shrink-0 rounded-full px-4 py-2 text-sm transition-colors hover:border-gold/60"
      >
        All projects
      </Link>
    </header>
  );
}
