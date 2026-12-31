import { afterAll, beforeAll, expect, test } from "vitest";
import { testDatabase } from "@/lib/testDatabase";
import { newPasswordLink, spendPasswordLink } from "./passwordLink";

let database: ReturnType<typeof testDatabase>;
let userId: string;
beforeAll(async () => {
  database = testDatabase();
  const user = await database.db.user.create({
    data: { email: "a@test.example", passwordHash: "old", organization: { create: { slug: "test", name: "Test" } } },
  });
  userId = user.id;
}, 30_000);
afterAll(() => database.drop());

const link = async (hours = 1) => new URL(await newPasswordLink(userId, hours, database.db), "http://x").searchParams.get("token")!;
const hash = async () => (await database.db.user.findUniqueOrThrow({ where: { id: userId } })).passwordHash;

test("sets the password once and signs out every device", async () => {
  await database.db.session.create({ data: { id: "s", userId, expiresAt: new Date(Date.now() + 60_000) } });
  const token = await link();
  const used = await Promise.all([spendPasswordLink(token, "new", database.db), spendPasswordLink(token, "new", database.db)]);
  expect(used.filter((id) => id === userId)).toHaveLength(1);
  expect(await hash()).toBe("new");
  expect(await database.db.session.count()).toBe(0);
  expect(await spendPasswordLink(token, "again", database.db)).toBeNull();
});

test("refuses expired, replaced and made-up links", async () => {
  const replaced = await link();
  const expired = await link(-1);
  for (const token of [replaced, expired, "", "nonsense"]) expect(await spendPasswordLink(token, "stolen", database.db)).toBeNull();
  expect(await hash()).toBe("new");
});
