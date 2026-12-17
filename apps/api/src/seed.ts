/**
 * Create the first workspace and its owner.
 * Usage: SEED_EMAIL=you@example.com SEED_PASSWORD=... SEED_WORKSPACE="Bindaz Life" pnpm --filter @bindaz/api seed
 */
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { prisma } from "@bindaz/db";

const email = process.env.SEED_EMAIL?.toLowerCase();
const password = process.env.SEED_PASSWORD;
const name = process.env.SEED_WORKSPACE ?? "Bindaz Life";
if (!email || !password || password.length < 10) {
  console.error("Set SEED_EMAIL and SEED_PASSWORD (10+ characters).");
  process.exit(1);
}

const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const ws = await prisma.workspace.upsert({ where: { slug }, create: { name, slug }, update: {} });
const user = await prisma.user.upsert({
  where: { email },
  create: { email, passwordHash: await bcrypt.hash(password, 12) },
  update: {},
});
await prisma.membership.upsert({
  where: { workspaceId_userId: { workspaceId: ws.id, userId: user.id } },
  create: { workspaceId: ws.id, userId: user.id, role: "OWNER" },
  update: {},
});
await prisma.botConfig.upsert({ where: { workspaceId: ws.id }, create: { workspaceId: ws.id, botName: "Bindaz Assistant" }, update: {} });
let web = await prisma.channel.findFirst({ where: { workspaceId: ws.id, type: "WEBCHAT" } });
if (!web) {
  web = await prisma.channel.create({
    data: { workspaceId: ws.id, type: "WEBCHAT", name: "Website", externalId: randomBytes(12).toString("base64url"), encryptedToken: "" },
  });
}
console.log(`Workspace "${ws.name}" ready. Website widget key: ${web.externalId}`);
await prisma.$disconnect();
