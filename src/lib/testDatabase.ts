import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { LOCAL_DATABASE } from "./databaseUrl";
import { connect } from "./db";

/** A new, empty database for one test file. It never touches the real one. */
export function testDatabase() {
  const name = `test_${randomBytes(6).toString("hex")}`;
  const url = new URL(LOCAL_DATABASE);
  url.pathname = name;
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url.href, DATABASE_URL_UNPOOLED: url.href },
    stdio: "pipe",
  });
  const db = connect(url.href);
  const drop = async () => {
    await db.$disconnect();
    url.pathname = "postgres";
    const admin = connect(url.href);
    await admin.$executeRawUnsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.$disconnect();
  };
  return { db, drop };
}
