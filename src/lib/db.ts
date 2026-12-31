import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { databaseUrl } from "./databaseUrl";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const connect = (connectionString: string) => new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

/** One client per process; the global survives hot reloads in development. */
export const db = globalForPrisma.prisma ?? connect(databaseUrl());
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
