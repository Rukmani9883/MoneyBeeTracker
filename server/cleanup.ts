import { db, pool } from "./db";
import {
  users,
  incomes,
  expenses,
  savings,
  vaultGoals,
  vaultTransactions,
  debts,
  bills,
  transactions,
  sessions,
} from "../shared/schema";
import { and, or, eq, lte, inArray, sql } from "drizzle-orm";

async function cleanupExpiredAccounts() {
  const now = Date.now();

  // Normal Sign Up accounts: 7 days after creation.
  const normalCutoff = new Date(
    now - 7 * 24 * 60 * 60 * 1000
  );

  // Temporary Demo accounts: 30 minutes of inactivity.
  const demoCutoff = new Date(
    now - 30 * 60 * 1000
  );

  try {
    const deletedCount = await db.transaction(async (tx) => {
      // Prevent concurrent cleanup jobs.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(721009)`
      );

      const expiredUsers = await tx
        .select({
          id: users.id,
          isDemoVisitor: users.isDemoVisitor,
        })
        .from(users)
        .where(
          and(
            eq(users.isPermanent, false),
            or(
              // Normal Sign Up accounts.
              and(
                eq(users.isDemoVisitor, false),
                lte(users.createdAt, normalCutoff)
              ),

              // Inactive temporary Demo accounts.
              and(
                eq(users.isDemoVisitor, true),
                sql`COALESCE(
                  ${users.lastActiveAt},
                  ${users.createdAt}
                ) <= ${demoCutoff.toISOString()}::timestamptz AT TIME ZONE 'UTC'`
              )
            )
          )
        )
        .for("update");

      const ids = expiredUsers.map((user) => user.id);

      const demoCount = expiredUsers.filter(
        (user) => user.isDemoVisitor
      ).length;

      const normalCount = expiredUsers.length - demoCount;

      console.log(
        `Eligible Demo visitor accounts: ${demoCount}`
      );

      console.log(
        `Eligible normal accounts: ${normalCount}`
      );

      // Dry-run protection.
      if (process.env.CLEANUP_DRY_RUN !== "false") {
        console.log(
          `[DRY RUN] ${ids.length} account(s) eligible for deletion.`
        );
        return 0;
      }

      if (ids.length === 0) return 0;

      // Remove sessions belonging to expired accounts.
      await tx.delete(sessions).where(
        sql`(${sessions.sess}->>'userId') IN
          (${sql.join(
            ids.map((id) => sql`${String(id)}`),
            sql`, `
          )})`
      );

      // Delete all associated financial records.
      await tx.delete(vaultTransactions).where(
        inArray(vaultTransactions.userId, ids)
      );

      await tx.delete(transactions).where(
        inArray(transactions.userId, ids)
      );

      await tx.delete(incomes).where(
        inArray(incomes.userId, ids)
      );

      await tx.delete(expenses).where(
        inArray(expenses.userId, ids)
      );

      await tx.delete(savings).where(
        inArray(savings.userId, ids)
      );

      await tx.delete(vaultGoals).where(
        inArray(vaultGoals.userId, ids)
      );

      await tx.delete(debts).where(
        inArray(debts.userId, ids)
      );

      await tx.delete(bills).where(
        inArray(bills.userId, ids)
      );

      // Delete selected accounts while protecting permanent accounts.
      await tx.delete(users).where(
        and(
          inArray(users.id, ids),
          eq(users.isPermanent, false)
        )
      );

      return ids.length;
    });

    console.log(`Deleted ${deletedCount} expired account(s).`);
  } catch (error) {
    console.error("Account cleanup failed:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

cleanupExpiredAccounts();


