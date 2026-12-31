/**
 * Starts this project's own Postgres in .postgres/, creating it the first time. It keeps running in
 * the background; `npm run db:stop` stops it. Does nothing when DATABASE_URL points elsewhere.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

// Keep in step with src/lib/databaseUrl.ts.
const [USER, PORT] = ["convrt", 5544];
const [mode] = process.argv.slice(2);
if (process.env.DATABASE_URL && !mode) process.exit(0);

const data = path.resolve(import.meta.dirname, "../.postgres");
// macOS refuses to start Postgres without a plain locale.
const env = { ...process.env, LC_ALL: "C" };

function findBin() {
  const brew = ["/opt/homebrew/opt", "/usr/local/opt"].flatMap((dir) =>
    existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith("postgresql@")).sort().reverse().map((f) => path.join(dir, f, "bin")) : [],
  );
  const bin = [...brew, ...(process.env.PATH ?? "").split(path.delimiter)].find((dir) => existsSync(path.join(dir, "pg_ctl")) && existsSync(path.join(dir, "initdb")));
  if (bin) return bin;
  console.error("Postgres isn't installed. On a Mac, run: brew install postgresql@18");
  process.exit(1);
}

const bin = findBin();
const run = (tool, args) => execFileSync(path.join(bin, tool), args, { env, stdio: ["ignore", "ignore", "inherit"] });
const isRunning = () => {
  try {
    execFileSync(path.join(bin, "pg_ctl"), ["status", "-D", data], { env, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

if (mode === "stop") {
  if (existsSync(data) && isRunning()) run("pg_ctl", ["stop", "-D", data, "-m", "fast"]);
} else {
  if (!existsSync(path.join(data, "PG_VERSION"))) {
    // Only this computer can connect, so there is no password.
    run("initdb", ["-D", data, "-U", USER, "--auth=trust", "--encoding=UTF8", "--no-locale"]);
  }
  if (!isRunning()) {
    run("pg_ctl", ["start", "-w", "-D", data, "-l", path.join(data, "server.log"), "-o", `-p ${PORT} -c listen_addresses=localhost -c unix_socket_directories=''`]);
  }
}
