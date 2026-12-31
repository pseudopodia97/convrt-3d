import { db } from "@/lib/db";
import { seedFlagship } from "@/lib/seed/seedFlagship";

async function main() {
  const result = await seedFlagship(db, { reset: process.argv.includes("--reset") });
  console.log(`Skyline Residences: ${result}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
