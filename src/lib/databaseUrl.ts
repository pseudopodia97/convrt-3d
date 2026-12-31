/** The project's own Postgres on this computer, run by scripts/local-db.mjs. */
export const LOCAL_DATABASE = "postgresql://convrt@localhost:5544/convrt3d";

export function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.VERCEL) throw new Error("DATABASE_URL is missing. Connect a Postgres database to this Vercel project.");
  return LOCAL_DATABASE;
}
