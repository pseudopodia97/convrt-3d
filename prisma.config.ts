import { defineConfig } from "prisma/config";
import { databaseUrl } from "./src/lib/databaseUrl";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Migrations need a direct connection. Neon gives its pooled one as DATABASE_URL.
  datasource: { url: process.env.DATABASE_URL_UNPOOLED ?? databaseUrl() },
});
