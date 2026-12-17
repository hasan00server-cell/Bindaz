import { PrismaClient } from "@prisma/client";
export * from "@prisma/client";

export const prisma = new PrismaClient();

/**
 * Run tenant-scoped queries inside a transaction with app.workspace_id set,
 * so Postgres Row-Level Security limits every query to that workspace.
 */
export function withWorkspace<T>(workspaceId: string, fn: (tx: Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0]) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceId}, true)`;
    return fn(tx);
  });
}
