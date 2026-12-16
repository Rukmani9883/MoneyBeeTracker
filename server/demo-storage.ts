
import { db } from "./db";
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
} from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

// Get the current calendar date in Indian Standard Time
function getDemoCurrentDate() {
  return new Date(Date.now() + 330 * 60 * 1000);
}

// Adjust sample dates to the current month in IST
function adjustDemoDate(value: Date | string | null) {
  if (!value) return value;

  const originalDate = new Date(
    new Date(value).getTime() + 330 * 60 * 1000
  );

  const now = getDemoCurrentDate();

  const lastDay = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() + 1,
      0
    )
  ).getUTCDate();

  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      Math.min(originalDate.getUTCDate(), lastDay),
      originalDate.getUTCHours(),
      originalDate.getUTCMinutes(),
      originalDate.getUTCSeconds(),
      originalDate.getUTCMilliseconds()
    ) - 330 * 60 * 1000
  );
}

export async function createTemporaryDemoUser(masterUserId: number) {
  return db.transaction(async (tx) => {
    const [master] = await tx
      .select()
      .from(users)
      .where(eq(users.id, masterUserId));

    if (
      !master ||
      master.username !== "Demo" ||
      !master.isPermanent
    ) {
      throw new Error("Permanent Demo account not found");
    }

    const uniqueId = randomBytes(16).toString("hex");
    const randomPassword = randomBytes(32).toString("hex");

    const now = getDemoCurrentDate();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth() + 1;

    const [temporaryUser] = await tx
      .insert(users)
      .values({
        username: `demo_${uniqueId}`,
        password: await bcrypt.hash(randomPassword, 10),
        name: "Demo Visitor",
        email: null,
        isPermanent: false,
        isDemoVisitor: true,
        lastActiveAt: new Date(),
      })
      .returning();

    // Copy records, adjust dates and map old IDs to new IDs.
    const copyRecords = async (table: any) => {
      const idMap = new Map<number, number>();

      const records = await tx
        .select()
        .from(table)
        .where(eq(table.userId, masterUserId));

      for (const record of records) {
        const { id, userId, ...data } = record;

        if (data.date) {
          data.date = adjustDemoDate(data.date);
        }

        if (data.dueDate) {
          data.dueDate = adjustDemoDate(data.dueDate);
        }

        if (data.deadline) {
          data.deadline = adjustDemoDate(data.deadline);
        }

        if (data.createdAt) {
          data.createdAt = adjustDemoDate(data.createdAt);
        }

        // Update savings month and year.
        if (table === savings) {
          const originalMonth = String(data.month);

          if (/^\d+$/.test(originalMonth)) {
            data.month = originalMonth.length === 2
              ? String(currentMonth).padStart(2, "0")
              : String(currentMonth);
          } else {
            const format = originalMonth.length === 3
              ? "short"
              : "long";

            data.month = now.toLocaleString("en-US", {
              month: format,
              timeZone: "UTC",
            });

            if (originalMonth === originalMonth.toLowerCase()) {
              data.month = data.month.toLowerCase();
            } else if (originalMonth === originalMonth.toUpperCase()) {
              data.month = data.month.toUpperCase();
            }
          }

          data.year = currentYear;
        }

        const [copy] = await tx
          .insert(table)
          .values({
            ...data,
            userId: temporaryUser.id,
          })
          .returning();

        idMap.set(id, copy.id);
      }

      return idMap;
    };

    const incomeIds = await copyRecords(incomes);
    const expenseIds = await copyRecords(expenses);

    await copyRecords(savings);
    const vaultGoalIds = await copyRecords(vaultGoals);

    const debtIds = await copyRecords(debts);
    const billIds = await copyRecords(bills);

    const sourceTransactions = await tx
      .select()
      .from(transactions)
      .where(eq(transactions.userId, masterUserId));

    for (const record of sourceTransactions) {
      const {
        id,
        userId,
        sourceId,
        destinationId,
        ...data
      } = record;

      let mappedSourceId: number | null = null;
      let mappedDestinationId: number | null = null;

      switch (record.type.toLowerCase()) {
        case "income":
          mappedSourceId =
            sourceId == null
              ? null
              : incomeIds.get(sourceId) ?? null;
          break;

        case "expense":
          mappedSourceId =
            sourceId == null
              ? null
              : expenseIds.get(sourceId) ?? null;
          break;

        case "debt":
          mappedSourceId =
            sourceId == null
              ? null
              : debtIds.get(sourceId) ?? null;
          break;

        case "bill":
          mappedSourceId =
            sourceId == null
              ? null
              : billIds.get(sourceId) ?? null;
          break;

        default:
          break;
      }

      await tx.insert(transactions).values({
        ...data,
        date: adjustDemoDate(record.date) as Date,
        userId: temporaryUser.id,
        sourceId: mappedSourceId,
        destinationId: mappedDestinationId,
      });
    }

    // Copy Vault transaction history from the permanent Demo account
    const sourceVaultTransactions = await tx
      .select()
      .from(vaultTransactions)
      .where(eq(vaultTransactions.userId, masterUserId));

    for (const record of sourceVaultTransactions) {
      const {
        id,
        userId,
        goalId,
        ...data
      } = record;

      await tx.insert(vaultTransactions).values({
        ...data,
        userId: temporaryUser.id,
        goalId: goalId == null
          ? null
          : vaultGoalIds.get(goalId) ?? null,
        date: adjustDemoDate(record.date) as Date,
      });
    }

    return temporaryUser;
  });
}

// Delete a temporary Demo account and all its associated data.
export async function deleteTemporaryDemoUser(userId: number) {
  return db.transaction(async (tx) => {
    // Coordinate with the existing automatic cleanup job.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(721009)`
    );

    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .for("update");

    // Account may already have been deleted.
    if (!user) return;

    // Protect permanent and normal accounts.
    if (
      user.isPermanent ||
      !/^demo_[a-f0-9]{32}$/.test(user.username)
    ) {
      throw new Error("Account is not a temporary Demo user");
    }

    // Delete associated sessions.
    await tx.delete(sessions).where(
      sql`(${sessions.sess}->>'userId') = ${String(userId)}`
    );

    // Delete all temporary financial records.
    await tx.delete(vaultTransactions)
      .where(eq(vaultTransactions.userId, userId));

    await tx.delete(transactions)
      .where(eq(transactions.userId, userId));

    await tx.delete(incomes)
      .where(eq(incomes.userId, userId));

    await tx.delete(expenses)
      .where(eq(expenses.userId, userId));

    await tx.delete(savings)
      .where(eq(savings.userId, userId));

    await tx.delete(vaultGoals)
      .where(eq(vaultGoals.userId, userId));

    await tx.delete(debts)
      .where(eq(debts.userId, userId));

    await tx.delete(bills)
      .where(eq(bills.userId, userId));

    // Delete the temporary account.
    await tx.delete(users).where(
      and(
        eq(users.id, userId),
        eq(users.isPermanent, false)
      )
    );
  });
}
