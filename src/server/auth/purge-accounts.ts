import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/server/db/client";

export type PurgeAccountsDbClient = Pick<
  PrismaClient,
  | "user"
  | "session"
  | "emailVerificationCode"
  | "passwordResetToken"
  | "oAuthIdentity"
  | "$transaction"
>;

export interface PurgeAccountsResult {
  found: number;
  purged: number;
  failed: number;
}

export interface PurgeAccountsDependencies {
  db?: PurgeAccountsDbClient;
  now?: Date;
}

/**
 * Hard-deletes login accounts and credential rows whose deleteAfter timestamp has passed,
 * running each user in an isolated transaction while preserving Member, payment, and gym rows.
 */
export async function purgeExpiredAccounts(
  deps: PurgeAccountsDependencies = {},
): Promise<PurgeAccountsResult> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? new Date();

  const dueUsers = await db.user.findMany({
    where: {
      deleteAfter: {
        not: null,
        lte: now,
      },
    },
    select: {
      id: true,
    },
  });

  let purged = 0;
  let failed = 0;

  for (const candidate of dueUsers) {
    try {
      const deleted = await db.$transaction(
        async (tx: Prisma.TransactionClient): Promise<boolean> => {
          const user = await tx.user.findUnique({
            where: { id: candidate.id },
            select: {
              id: true,
              deleteAfter: true,
            },
          });

          if (!user || !user.deleteAfter || user.deleteAfter > now) {
            return false;
          }

          await tx.session.deleteMany({ where: { userId: user.id } });
          await tx.emailVerificationCode.deleteMany({
            where: { userId: user.id },
          });
          await tx.passwordResetToken.deleteMany({
            where: { userId: user.id },
          });
          await tx.oAuthIdentity.deleteMany({ where: { userId: user.id } });
          await tx.user.delete({ where: { id: user.id } });

          return true;
        },
      );

      if (deleted) {
        purged += 1;
      }
    } catch (error: unknown) {
      void error;
      failed += 1;
    }
  }

  console.info(
    `[cron] purge-accounts found=${dueUsers.length} purged=${purged} failed=${failed}`,
  );

  return {
    found: dueUsers.length,
    purged,
    failed,
  };
}
