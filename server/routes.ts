import type { Express, Request, Response, NextFunction } from "express";
import {createTemporaryDemoUser, deleteTemporaryDemoUser,} from "./demo-storage";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { 
  insertUserSchema, 
  insertIncomeSchema,
  insertExpenseSchema,
  insertSavingsSchema,
  insertVaultGoalSchema,
  insertDebtSchema,
  insertBillSchema,
  insertTransactionSchema
} from "@shared/schema";
import { formatISO } from "date-fns";
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { pool, db } from './db';
import { sql, and, eq, gt } from 'drizzle-orm';
import { users, vaultTransactions } from "@shared/schema";

// Extend Express Request type to include our session data
declare module 'express-session' {
  interface SessionData {
    userId?: number;
    isDemoVisitor?: boolean;
    lastDemoActivity?: number;
  }
}

// Authentication middleware
const isAuthenticated = (req: Request, res: Response, next: NextFunction) => {
  console.log("Authentication check - User ID:", req.session?.userId);
  
  if (req.session && req.session.userId) {
    console.log("User authenticated:", req.session.userId);
    next();
  } else {
    console.log("Authentication failed - no valid session");
    res.status(401).json({ message: 'Unauthorized' });
  }
};

export async function registerRoutes(app: Express): Promise<Server> {
  // Set up session middleware
  console.log("Setting up session middleware");
  
  // Ensure the session table exists
  try {
    // Connect to the existing sessions table
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS sessions (
        sid VARCHAR(255) NOT NULL PRIMARY KEY,
        sess JSON NOT NULL,
        expire TIMESTAMP(6) NOT NULL
      )
    `);
    console.log("Session table created/verified");
    
    // Check if there's any data in the sessions table
    const result = await db.execute(sql`SELECT COUNT(*) FROM sessions`);
    console.log("Current session count:", result.rows?.[0]?.count || 0);
  } catch (err) {
    console.error("Error verifying session table:", err);
  }
  
  const PgSession = connectPgSimple(session);
  app.set("trust proxy", 1);
  const sessionStore = new PgSession({
    pool,
    tableName: 'sessions', // Use the existing sessions table
    createTableIfMissing: true,
  });
  
  app.use(
    session({
      store: sessionStore,
      name: 'connect.sid', // Use the default Express session cookie name for consistency
      secret: process.env.SESSION_SECRET!,
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: process.env.NODE_ENV === "production", // Set to false for development since we're not using HTTPS
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        path: '/',
      },
      rolling: true, // Resets cookie expiration on each request
    })
  );
  

  // prefix all routes with /api
  const api = "/api";

  // Validate sessions and enforce Demo inactivity expiry.
  app.use(api, async (req: Request, res: Response, next: NextFunction) => {
    const userId = req.session?.userId;

    if (!userId) {
      return next();
    }

    try {
      const user = await storage.getUser(userId);

      const isPermanentDemo =
        user?.username === "Demo" &&
        user?.isPermanent === true;

      const lastActivity =
        user?.lastActiveAt ?? user?.createdAt;

      const isExpiredDemo =
        user?.isDemoVisitor === true &&
        user?.isPermanent === false &&
        (
          !lastActivity ||
          Date.now() - new Date(lastActivity).getTime()
            >= 30 * 60 * 1000
        );

      // Allow an expired Demo visitor to explicitly log out
      // so their temporary account is deleted immediately.
      if (
        isExpiredDemo &&
        req.method === "POST" &&
        req.path === "/auth/logout"
      ) {
        return next();
      }

      if (!user || isPermanentDemo || isExpiredDemo) {
        return req.session.destroy((err) => {
          if (err) {
            console.error("Session destruction failed:", err);

            return res.status(500).json({
              message: "Unable to invalidate session",
            });
          }

          res.clearCookie("connect.sid", { path: "/" });

          return res.status(401).json({
            message: isExpiredDemo
              ? "Demo session expired due to inactivity"
              : "Unauthorized",
          });
        });
      }

      return next();

    } catch (error) {
      console.error("Session validation failed:", error);

      return res.status(500).json({
        message: "Unable to validate session",
      });
    }
  });

  // All financial endpoints require a valid session and must only access its records.
  // This guard is registered before every financial route.
  const financialResources = new Set([
    'incomes', 'expenses', 'savings', 'vault-goals', 'debts', 'bills',
    'transactions', 'dashboard', 'demo-data',
    'reset-data', 'vault-transactions'
  ]);
  const recordLoaders: Record<string, (id: number) => Promise<{ userId: number } | undefined>> = {
    incomes: (id) => storage.getIncomeById(id),
    expenses: (id) => storage.getExpenseById(id),
    savings: (id) => storage.getSavingById(id),
    'vault-goals': (id) => storage.getVaultGoalById(id),
    debts: (id) => storage.getDebtById(id),
    bills: (id) => storage.getBillById(id),
    transactions: (id) => storage.getTransactionById(id),
  };
  app.use(api, async (req: Request, res: Response, next: NextFunction) => {
    const [resource, recordId] = req.path.split('/').filter(Boolean);
    if (!financialResources.has(resource)) return next();
    if (!req.session?.userId) return res.status(401).json({ message: 'Unauthorized' });

    // Prevent clients from changing the ownership of existing records.
    if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
      req.body.userId = req.session.userId;
    }
    // Some older frontend requests still include userId as a query parameter.
    // The handlers use the session ID instead, so the query value is ignored.
     if (recordId && recordLoaders[resource] &&
      !["monthly", "recent", "upcoming", "owed-by-user", "owed-to-user"].includes(recordId)) {
       if (!/^[1-9]\d*$/.test(recordId) ||
           !Number.isSafeInteger(Number(recordId))) {
         return res.status(400).json({
           message: "Invalid record ID"
         });
       }
      try {
        const record = await recordLoaders[resource](Number(recordId));
        if (!record || record.userId !== req.session.userId) {
          return res.status(404).json({ message: 'Record not found' });
        }
      } catch (error) {
        console.error('Record authorization failed:', error);
        return res.status(500).json({ message: 'Unable to verify record ownership' });
      }
    }
    next();
  });

  // User routes
  app.post(`${api}/auth/register`, async (req: Request, res: Response) => {
    try {
      const userData = insertUserSchema.parse(req.body);
      const existingUser = await storage.getUserByUsername(userData.username);
      
      if (existingUser) {
        return res.status(400).json({ message: "Username already exists" });
      }
      
      // Hash password
      const bcrypt = await import('bcryptjs');
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(userData.password, salt);
      
      // Create user with hashed password
      const user = await storage.createUser({
        ...userData,
        password: hashedPassword
      });
      
      // Don't return password in response
      const { password, ...userWithoutPassword } = user;
      
      res.status(201).json(userWithoutPassword);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post(`${api}/auth/login`, async (req: Request, res: Response) => {
    try {
      console.log("Login attempt with username:", req.body.username);
      
      const { username, password } = req.body;
      const user = await storage.getUserByUsername(username);
      
      if (!user) {
        console.log("User not found:", username);
        return res.status(401).json({ message: "Invalid credentials" });
      }
      
      console.log("User found:", user.id, user.username);
      
      // Compare hashed password
      const bcrypt = await import('bcryptjs');
      const isPasswordValid = await bcrypt.compare(password, user.password);
      
      if (!isPasswordValid) {
        console.log("Invalid password for user:", username);
        return res.status(401).json({ message: "Invalid credentials" });
      }
      
      // Give Demo visitors their own temporary copy of the data.
      // Normal users continue using their existing accounts.
      let loginUser = user;
      
      const isDemoVisitor =
        user.username === "Demo" && user.isPermanent === true;
      
      if (isDemoVisitor) {
        loginUser = await createTemporaryDemoUser(user.id);
      }
      
      // Set the authenticated account in the session.
      req.session.userId = loginUser.id;
      req.session.isDemoVisitor = isDemoVisitor;
      
      if (isDemoVisitor) {
        req.session.lastDemoActivity = Date.now();
      } else {
        delete req.session.lastDemoActivity;
      }

      console.log("Setting session user ID:", user.id);
      
      // Save session explicitly to ensure it's stored before responding
      req.session.save((err) => {
        if (err) {
          console.error("Session save error:", err);
          return res.status(500).json({ message: "Failed to save session" });
        }
        
        // Don't return password in response
        const { password: userPassword, ...userWithoutPassword } = loginUser;
        
        // Check our session data again after save
        console.log("After save - User ID in session:", req.session.userId);
        
        console.log("Login successful for user:", username);
        
        res.status(200).json(userWithoutPassword);
      });
    } catch (error: any) {
      console.error("Login error:", error);
      res.status(400).json({ message: error.message || "Login failed" });
    }
  });
  
  app.get(`${api}/auth/user`, isAuthenticated, async (req: Request, res: Response) => {
    try {
      console.log("Get user profile - User ID from session:", req.session.userId);
      
      const userId = req.session.userId;
      if (!userId) {
        console.log("No user ID in session");
        return res.status(401).json({ message: "No user associated with this session" });
      }
      
      console.log("Retrieving user with ID:", userId);
      const user = await storage.getUser(userId);
      
      if (!user) {
        console.log("User not found in database:", userId);
        return res.status(404).json({ message: "User not found" });
      }
      
      console.log("User found:", user.id, user.username);
      
      // Don't return password in response
      const { password, ...userWithoutPassword } = user;
      
      res.status(200).json(userWithoutPassword);
    } catch (error: any) {
      console.error("Error retrieving user profile:", error);
      res.status(400).json({ message: error.message || "Error retrieving user" });
    }
  });

  // Record actual Demo visitor activity.
  app.post(`${api}/auth/demo-activity`, isAuthenticated,
    async (req: Request, res: Response) => {
      try {
        if (req.session.isDemoVisitor !== true) {
          return res.status(403).json({
            message: "Not a Demo visitor"
          });
        }
  
        const userId = req.session.userId!;
        const now = new Date();
        const cutoff = new Date(
          now.getTime() - 30 * 60 * 1000
        );
  
        const [updatedUser] = await db
          .update(users)
          .set({
            lastActiveAt: now
          })
          .where(
            and(
              eq(users.id, userId),
              eq(users.isDemoVisitor, true),
              eq(users.isPermanent, false),
              gt(users.lastActiveAt, cutoff)
            )
          )
          .returning({ id: users.id });
  
        if (!updatedUser) {
          return res.status(401).json({
            message: "Demo session expired or unavailable"
          });
        }
  
        return res.status(200).json({
          success: true
        });
  
      } catch (error) {
        console.error("Demo activity update failed:", error);
  
        return res.status(500).json({
          message: "Unable to record activity"
        });
      }
    }
  );
  
  app.post(`${api}/auth/logout`, async (req: Request, res: Response) => {
    console.log("Logout request");
  
    try {
      const userId = req.session?.userId;
      const isDemoVisitor = req.session?.isDemoVisitor === true;
  
      // Delete only authenticated temporary Demo accounts.
      if (userId && isDemoVisitor) {
        await deleteTemporaryDemoUser(userId);
        console.log("Temporary Demo account deleted:", userId);
      }
  
      // Destroy the session for both account types.
      if (req.session) {
        return req.session.destroy((err) => {
          if (err) {
            console.error("Session destroy error:", err);
  
            return res.status(500).json({
              message: "Failed to logout"
            });
          }
  
          res.clearCookie("connect.sid", { path: "/" });
  
          return res.status(200).json({
            message: "Logged out successfully"
          });
        });
      }
  
      res.clearCookie("connect.sid", { path: "/" });
  
      return res.status(200).json({
        message: "Already logged out"
      });
  
    } catch (error) {
      console.error("Logout error:", error);
  
      return res.status(500).json({
        message: "Unable to complete logout"
      });
    }
  });
  
  // Enhanced reset data route with improved logging and error handling
  app.post(`${api}/reset-data`, isAuthenticated, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      console.log(`Attempting to reset all data for user ID: ${userId}`);
      
      // Check if user exists
      const user = await storage.getUser(userId);
      if (!user) {
        console.error(`Reset data failed: User ID ${userId} not found`);
        return res.status(404).json({ message: "User not found" });
      }
      
      // First check if there is data to delete
      const beforeIncomes = await storage.getIncomes(userId);
      const beforeExpenses = await storage.getExpenses(userId);
      const beforeGoals = await storage.getVaultGoals(userId);
      const beforeTransactions = await storage.getRecentTransactions(userId, 1000);
      
      console.log(`Before reset - Data counts for user ${userId}:
        Incomes: ${beforeIncomes.length}
        Expenses: ${beforeExpenses.length}
        Goals: ${beforeGoals.length}
        Transactions: ${beforeTransactions.length}
      `);
      
      // Perform the reset operation
      const success = await storage.clearAllData(userId);
      
      if (success) {
        // Verify data was actually cleared
        const afterIncomes = await storage.getIncomes(userId);
        const afterExpenses = await storage.getExpenses(userId);
        const afterGoals = await storage.getVaultGoals(userId);
        const afterTransactions = await storage.getRecentTransactions(userId, 1000);
        
        console.log(`After reset - Data counts for user ${userId}:
          Incomes: ${afterIncomes.length}
          Expenses: ${afterExpenses.length}
          Goals: ${afterGoals.length}
          Transactions: ${afterTransactions.length}
        `);
        
        // Confirm all data is actually cleared
        if (afterIncomes.length === 0 && 
            afterExpenses.length === 0 && 
            afterGoals.length === 0 && 
            afterTransactions.length === 0) {
          console.log(`All data successfully cleared for user ${userId}`);
          return res.status(200).json({ message: "All data has been reset successfully" });
        } else {
          console.error(`Reset data partially failed for user ${userId}: Some data remains`);
          return res.status(500).json({ message: "Data reset partially completed. Some data may still be present." });
        }
      } else {
        console.error(`Reset data failed for user ${userId}: clearAllData returned false`);
        return res.status(500).json({ message: "Failed to reset data" });
      }
    } catch (error) {
      console.error(`Error in reset-data endpoint:`, error);
      return res.status(500).json({ message: "An error occurred while resetting data" });
    }
  });

  // Income routes
  app.get(`${api}/incomes`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      
      // Check if month and year are provided for filtering
      const month = req.query.month !== undefined ? parseInt(req.query.month as string) : undefined;
      const year = req.query.year !== undefined ? parseInt(req.query.year as string) : undefined;
      
      let incomes;
      
      if (month !== undefined && year !== undefined && !isNaN(month) && !isNaN(year)) {
        // Filter incomes by month and year
        incomes = await storage.getMonthlyIncome(userId, month, year);
      } else {
        // Get all incomes if no date filter
        incomes = await storage.getIncomes(userId);
      }
      
      res.status(200).json(incomes);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post(`${api}/incomes`, async (req: Request, res: Response) => {
    try {
      const incomeData = insertIncomeSchema.parse({ ...req.body, userId: req.session.userId! });
      const income = await storage.createIncome(incomeData);
      res.status(201).json(income);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get(`${api}/incomes/monthly`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const month = parseInt(req.query.month as string);
      const year = parseInt(req.query.year as string);
      
      if (isNaN(userId) || isNaN(month) || isNaN(year)) {
        return res.status(400).json({ message: "Invalid parameters" });
      }
      
      const incomes = await storage.getMonthlyIncome(userId, month, year);
      const total = await storage.getTotalIncome(userId, month, year);
      
      res.status(200).json({ incomes, total });
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get(`${api}/incomes/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const income = await storage.getIncomeById(id);
      
      if (!income) {
        return res.status(404).json({ message: "Income not found" });
      }
      
      res.status(200).json(income);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.put(`${api}/incomes/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const { userId: _ignoredUserId, id: _ignoredId, ...incomeData } = req.body;
      
      // Convert date string to Date object if present
      if (incomeData.date && typeof incomeData.date === 'string') {
        incomeData.date = new Date(incomeData.date);
      }
      
      const updatedIncome = await storage.updateIncome(id, incomeData);
      
      if (!updatedIncome) {
        return res.status(404).json({ message: "Income not found" });
      }
      
      res.status(200).json(updatedIncome);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete(`${api}/incomes/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const success = await storage.deleteIncome(id);
      
      if (!success) {
        return res.status(404).json({ message: "Income not found" });
      }
      
      res.status(204).send();
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });



  // Expense routes
  app.get(`${api}/expenses`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
  
      const month = Number(req.query.month);
      const year = Number(req.query.year);
  
      const hasPeriod =
        req.query.month !== undefined ||
        req.query.year !== undefined;
  
      if (
        hasPeriod &&
        (!Number.isInteger(month) ||
          month < 1 ||
          month > 12 ||
          !Number.isInteger(year))
      ) {
        return res.status(400).json({
          message: "Invalid month or year"
        });
      }
  
      const regularExpenses = hasPeriod
        ? await storage.getMonthlyExpenses(userId, month, year)
        : await storage.getExpenses(userId);

      // Retrieve Vault transaction history
      const vaultHistory = hasPeriod
        ? await storage.getMonthlyVaultTransactions(
            userId, month, year
          )
        : await db
            .select()
            .from(vaultTransactions)
            .where(eq(vaultTransactions.userId, userId));

      // Convert Vault-funded expenses into expense records
      const vaultExpenses = vaultHistory
        .filter(transaction =>
          transaction.type === "withdrawal" ||
          transaction.type === "deletion_expense"
        )
        .map(transaction => ({
          id: -(transaction.id * 2 + 1),
          userId: transaction.userId,
          name: transaction.purpose?.trim() ||
            `Vault: ${transaction.goalName}`,
          amount: transaction.amount,
          category: "Vault",
          date: transaction.date,
          recurring: false,
          frequency: null,
          notes: `Funded from Vault goal: ${transaction.goalName}`,
          isBillPayment: false,
          isVaultExpense: true
        }));

      if (req.query.includeBillPayments !== "true") {
        const combinedExpenses = [
          ...regularExpenses.map(expense => ({
            ...expense,
            isBillPayment: false,
            isVaultExpense: false
          })),
          ...vaultExpenses
        ];

        combinedExpenses.sort((a, b) =>
          new Date(b.date).getTime() -
          new Date(a.date).getTime() ||
          b.id - a.id
        );

        return res.status(200).json(combinedExpenses);
      }
  
      const monthlyTransactions = hasPeriod
        ? await storage.getMonthlyTransactions(userId, month, year)
        : await storage.getTransactions(userId);
  
      const billExpenses = monthlyTransactions
        .filter(transaction => transaction.type === "bill")
        .map(transaction => ({
          id: -(transaction.id * 2),
          userId: transaction.userId,
          name: transaction.description,
          amount: transaction.amount,
          category: transaction.category || "Bills",
          date: transaction.date,
          recurring: false,
          frequency: null,
          notes: "Paid through Bill Reminder",
          isBillPayment: true,
          isVaultExpense: false
        }));
  
      const combinedExpenses = [
        ...regularExpenses.map(expense => ({
          ...expense,
          isBillPayment: false,
          isVaultExpense: false
        })),
        ...billExpenses,
        ...vaultExpenses
      ];
  
      combinedExpenses.sort((a, b) => {
        const dateDifference =
          new Date(b.date).getTime() -
          new Date(a.date).getTime();
  
        return dateDifference || b.id - a.id;
      });
  
      return res.status(200).json(combinedExpenses);
  
    } catch (error: any) {
      console.error("Error fetching expenses:", error);
  
      return res.status(500).json({
        message: error.message || "Error retrieving expenses"
      });
    }
  });

  app.post(`${api}/expenses`, async (req: Request, res: Response) => {
    try {
      const expenseData = insertExpenseSchema.parse({ ...req.body, userId: req.session.userId! });
      const expense = await storage.createExpense(expenseData);
      res.status(201).json(expense);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get(`${api}/expenses/monthly`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const month = Number(req.query.month);
      const year = Number(req.query.year);

      if (
        !Number.isInteger(month) ||
        month < 1 ||
        month > 12 ||
        !Number.isInteger(year) ||
        year < 1900 ||
        year > 9999
      ) {
        return res.status(400).json({
          message: "Invalid month or year"
        });
      }

      // Get regular monthly expenses
      const regularExpenses = await storage.getMonthlyExpenses(
        userId, month, year
      );

      // Get monthly bill payments
      const monthlyTransactions = await storage.getMonthlyTransactions(
        userId, month, year
      );

      const billExpenses = monthlyTransactions
        .filter(transaction => transaction.type === "bill")
        .map(transaction => ({
          id: -(transaction.id * 2),
          userId: transaction.userId,
          name: transaction.description,
          amount: transaction.amount,
          category: transaction.category || "Bills",
          date: transaction.date,
          recurring: false,
          frequency: null,
          notes: "Paid through Bill Reminder",
          isBillPayment: true,
          isVaultExpense: false
        }));

      // Get monthly Vault-funded expenses
      const vaultHistory = await storage.getMonthlyVaultTransactions(
        userId, month, year
      );

      const vaultExpenses = vaultHistory
        .filter(transaction =>
          transaction.type === "withdrawal" ||
          transaction.type === "deletion_expense"
        )
        .map(transaction => ({
          id: -(transaction.id * 2 + 1),
          userId: transaction.userId,
          name: transaction.purpose?.trim() ||
            `Vault: ${transaction.goalName}`,
          amount: transaction.amount,
          category: "Vault",
          date: transaction.date,
          recurring: false,
          frequency: null,
          notes: `Funded from Vault goal: ${transaction.goalName}`,
          isBillPayment: false,
          isVaultExpense: true
        }));

      // Combine all expense sources
      const expenses = [
        ...regularExpenses.map(expense => ({
          ...expense,
          isBillPayment: false,
          isVaultExpense: false
        })),
        ...billExpenses,
        ...vaultExpenses
      ];

      // Sort newest expenses first
      expenses.sort((a, b) =>
        new Date(b.date).getTime() -
        new Date(a.date).getTime() ||
        b.id - a.id
      );

      // Calculate combined monthly expense total
      const total = expenses.reduce(
        (sum, expense) => sum + expense.amount,
        0
      );

      res.status(200).json({ expenses, total });

    } catch (error) {
      console.error("Error fetching monthly expenses:", error);

      res.status(500).json({
        message: "Failed to fetch monthly expenses"
      });
    }
  });

  app.get(`${api}/expenses/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const expense = await storage.getExpenseById(id);
      
      if (!expense) {
        return res.status(404).json({ message: "Expense not found" });
      }
      
      res.status(200).json(expense);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.put(`${api}/expenses/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const { userId: _ignoredUserId, id: _ignoredId, ...expenseData } = req.body;

      // Convert date string to Date object before updating
      if (expenseData.date !== undefined) {
        if (typeof expenseData.date !== "string") {
          return res.status(400).json({ message: "Invalid expense date" });
        }
      
        const parsedDate = new Date(expenseData.date);
      
        if (isNaN(parsedDate.getTime())) {
          return res.status(400).json({ message: "Invalid expense date" });
        }
        expenseData.date = parsedDate;
      }
      const updatedExpense = await storage.updateExpense(id, expenseData);
      
      if (!updatedExpense) {
        return res.status(404).json({ message: "Expense not found" });
      }
      
      res.status(200).json(updatedExpense);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete(`${api}/expenses/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const success = await storage.deleteExpense(id);
      
      if (!success) {
        return res.status(404).json({ message: "Expense not found" });
      }
      
      res.status(204).send();
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });



  // Savings routes
  app.get(`${api}/savings`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      
      // Check if month and year are provided for filtering
      // Convert to 0-based month if provided, or use -1 as a sentinel
      const month = req.query.month !== undefined ? parseInt(req.query.month as string) - 1 : -1;
      const year = req.query.year !== undefined ? parseInt(req.query.year as string) : undefined;
      
      let savings;
      
      // If both month and year are valid
      if (month >= 0 && month < 12 && year !== undefined && !isNaN(year)) {
        // Get the month name for filtering
        const monthNames = ["January", "February", "March", "April", "May", "June", 
                          "July", "August", "September", "October", "November", "December"];
        
        // Filter savings by month and year
        savings = await storage.getSavings(userId);
        
        // Debug what's being filtered
        console.log("Filtering savings: looking for", monthNames[month], year);
        console.log("Available savings:", savings.map(s => ({ month: s.month, year: s.year })));
        
        savings = savings.filter(saving => 
          saving.month === monthNames[month] && saving.year === year
        );
      } else {
        // Get all savings if no date filter
        savings = await storage.getSavings(userId);
      }
      
      res.status(200).json(savings);
    } catch (error: any) {
      console.error("Error fetching savings:", error);
      res.status(400).json({ message: error.message || "Error fetching savings data" });
    }
  });

  app.post(`${api}/savings`, async (req: Request, res: Response) => {
    try {
      const savingData = insertSavingsSchema.parse({ ...req.body, userId: req.session.userId! });
      const saving = await storage.createSaving(savingData);
      res.status(201).json(saving);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get(`${api}/savings/monthly`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const month = req.query.month as string;
      const year = parseInt(req.query.year as string);
      
      if (isNaN(userId) || !month || isNaN(year)) {
        return res.status(400).json({ message: "Invalid parameters" });
      }
      
      const saving = await storage.getMonthlySavings(userId, month, year);
      
      if (!saving) {
        return res.status(404).json({ message: "Savings not found for this month" });
      }
      
      res.status(200).json(saving);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.put(`${api}/savings/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const { userId: _ignoredUserId, id: _ignoredId, ...savingData } = req.body;
      const updatedSaving = await storage.updateSaving(id, savingData);
      
      if (!updatedSaving) {
        return res.status(404).json({ message: "Saving not found" });
      }
      
      res.status(200).json(updatedSaving);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

    // Monthly Vault transaction history
  app.get(`${api}/vault-transactions`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const month = Number(req.query.month);
      const year = Number(req.query.year);

      if (
        !Number.isInteger(month) ||
        month < 1 ||
        month > 12 ||
        !Number.isInteger(year) ||
        year < 1900 ||
        year > 9999
      ) {
        return res.status(400).json({
          message: "Invalid month or year"
        });
      }

      const history = await storage.getMonthlyVaultTransactions(
        userId, month, year
      );

      return res.status(200).json(history);

    } catch (error) {
      console.error("Failed to fetch Vault history:", error);

      return res.status(500).json({
        message: "Failed to fetch Vault history"
      });
    }
  });

  // Vault Goals routes
  app.get(`${api}/vault-goals`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      
      const goals = await storage.getVaultGoals(userId);
      res.status(200).json(goals);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post(`${api}/vault-goals`, async (req: Request, res: Response) => {
    try {
      const goalData = insertVaultGoalSchema.parse({ ...req.body, userId: req.session.userId! });
      const goal = await storage.createVaultGoal(goalData);
      res.status(201).json(goal);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get(`${api}/vault-goals/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const goal = await storage.getVaultGoalById(id);
      
      if (!goal) {
        return res.status(404).json({ message: "Goal not found" });
      }
      
      res.status(200).json(goal);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.put(`${api}/vault-goals/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);

      // Prevent direct modification of ownership,
      // record identity and Vault balance
      const {
        userId: _ignoredUserId,
        id: _ignoredId,
        currentAmount: _ignoredCurrentAmount,
        createdAt: _ignoredCreatedAt,
        ...goalData
      } = req.body;

      const updatedGoal = await storage.updateVaultGoal(
        id, goalData
      );

      if (!updatedGoal) {
        return res.status(404).json({
          message: "Goal not found"
        });
      }

      return res.status(200).json(updatedGoal);

    } catch (error) {
      return res.status(400).json({
        message: error instanceof Error
          ? error.message
          : "Failed to update Vault goal"
      });
    }
  });

  app.delete(`${api}/vault-goals/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const { action } = req.body ?? {};

      if (
        action !== undefined &&
        action !== "return" &&
        action !== "expense"
      ) {
        return res.status(400).json({
          message: "Invalid deletion option"
        });
      }

      const success = await storage.deleteVaultGoal(
        id, action
      );
      
      if (!success) {
        return res.status(404).json({ message: "Goal not found" });
      }
      
      res.status(204).send();
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post(`${api}/vault-goals/:id/add-funds`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const { amount } = req.body;
      
      if (
        typeof amount !== "number" ||
        !Number.isFinite(amount) ||
        amount <= 0
      ) {
        return res.status(400).json({
          message: "Invalid amount"
        });
      }
      
      const updatedGoal = await storage.addFundsToGoal(id, amount);
      
      if (!updatedGoal) {
        return res.status(404).json({ message: "Goal not found" });
      }
      
      res.status(200).json(updatedGoal);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post(`${api}/vault-goals/:id/withdraw-funds`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const {
        amount,
        purpose,
        destination = "expense"
      } = req.body ?? {};

      if (
        typeof amount !== "number" ||
        !Number.isFinite(amount) ||
        amount <= 0
      ) {
        return res.status(400).json({
          message: "Invalid amount"
        });
      }

      if (
        purpose !== undefined &&
        purpose !== null &&
        typeof purpose !== "string"
      ) {
        return res.status(400).json({
          message: "Invalid withdrawal purpose"
        });
      }

      if (
        destination !== "expense" &&
        destination !== "return"
      ) {
        return res.status(400).json({
          message: "Invalid withdrawal destination"
        });
      }

      const updatedGoal = await storage.withdrawFundsFromGoal(
        id,
        amount,
        purpose?.trim() || undefined,
        destination
      );

      if (!updatedGoal) {
        return res.status(404).json({
          message: "Goal not found"
        });
      }

      return res.status(200).json(updatedGoal);

    } catch (error) {
      return res.status(400).json({
        message: error instanceof Error
          ? error.message
          : "Failed to withdraw funds"
      });
    }
  });

  // Debt Manager routes
  app.get(`${api}/debts`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      
      const debts = await storage.getDebts(userId);
      res.status(200).json(debts);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get(`${api}/debts/owed-by-user`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      
      const debts = await storage.getOwedByUserDebts(userId);
      const total = await storage.getTotalDebts(userId, true);
      res.status(200).json({ debts, total });
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get(`${api}/debts/owed-to-user`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      
      const debts = await storage.getOwedToUserDebts(userId);
      const total = await storage.getTotalDebts(userId, false);
      res.status(200).json({ debts, total });
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post(`${api}/debts`, async (req: Request, res: Response) => {
    try {
      const debtData = insertDebtSchema.parse({ ...req.body, userId: req.session.userId! });
      const debt = await storage.createDebt(debtData);
      res.status(201).json(debt);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get(`${api}/debts/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const debt = await storage.getDebtById(id);
      
      if (!debt) {
        return res.status(404).json({ message: "Debt not found" });
      }
      
      res.status(200).json(debt);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.put(`${api}/debts/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const { userId: _ignoredUserId, id: _ignoredId, ...debtData } = req.body;
      
      // Convert date string to Date object if present
      if (debtData.dueDate && typeof debtData.dueDate === 'string') {
        debtData.dueDate = new Date(debtData.dueDate);
      }
      
      const updatedDebt = await storage.updateDebt(id, debtData);
      
      if (!updatedDebt) {
        return res.status(404).json({ message: "Debt not found" });
      }
      
      res.status(200).json(updatedDebt);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete(`${api}/debts/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const success = await storage.deleteDebt(id);
      
      if (!success) {
        return res.status(404).json({ message: "Debt not found" });
      }
      
      res.status(204).send();
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Bills routes
  app.get(`${api}/bills`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      
      // Check if month and year are provided for filtering
      // Note: Frontend sends 1-based month, but JS Date uses 0-based month
      const month = req.query.month !== undefined ? parseInt(req.query.month as string) - 1 : undefined;
      const year = req.query.year !== undefined ? parseInt(req.query.year as string) : undefined;
      
      let bills;
      
      try {
        // Get all bills first
        bills = await storage.getBills(userId);
        
        // If month and year are provided, filter the bills
        if (month !== undefined && year !== undefined && !isNaN(month) && !isNaN(year) && month >= 0 && month < 12) {
          console.log(`Filtering bills for month ${month + 1} and year ${year}`);
          
          // Filter bills by due date in the specified month and year
          bills = bills.filter(bill => {
            if (!bill.dueDate) return true; // Include bills without due dates
            
            const dueDate = new Date(bill.dueDate);
            return dueDate.getMonth() === month && dueDate.getFullYear() === year;
          });
        }
      } catch (err: any) {
        console.error("Error processing bills:", err);
        bills = []; // Use empty array on error
      }
      
      res.status(200).json(bills);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post(`${api}/bills`, async (req: Request, res: Response) => {
    try {
      const billData = insertBillSchema.parse({ ...req.body, userId: req.session.userId! });
      const bill = await storage.createBill(billData);
      res.status(201).json(bill);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get(`${api}/bills/upcoming`, isAuthenticated, async (req: Request, res: Response) => {
    try {
      // Get current date values
      const now = new Date();
      
      // We have verified user is authenticated with isAuthenticated middleware
      const userId = (req.session as any).userId;
      
      // Default to 30 days ahead
      const daysAhead = 30;
      
      console.log(`Fetching upcoming bills for user ${userId} for next ${daysAhead} days`);
      
      // Get all bills for the user
      const allBills = await storage.getBills(userId);
      console.log(`Found ${allBills.length} total bills for user ${userId}`);
      
      if (!allBills || allBills.length === 0) {
        return res.status(200).json([]);
      }
      
      // Calculate future date
      const futureDate = new Date();
      futureDate.setDate(now.getDate() + daysAhead);
      
      // Filter upcoming bills (not paid and due date in the future or today)
      const upcomingBills = allBills.filter(bill => {
        if (!bill.dueDate) return false;
        
        const dueDate = new Date(bill.dueDate);
        // Check if bill is unpaid and due date is between now and future date
        return !bill.isPaid && dueDate >= now && dueDate <= futureDate;
      });
      
      console.log(`Filtered to ${upcomingBills.length} upcoming bills`);
      
      // Sort by due date
      upcomingBills.sort((a, b) => {
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      });
      
      // Log the upcoming bills for debugging
      upcomingBills.forEach(bill => {
        console.log(`Upcoming bill: ${bill.name}, amount: ${bill.amount}, date: ${bill.dueDate}`);
      });
      
      return res.json(upcomingBills);
    } catch (error) {
      console.error("Error in upcoming bills endpoint:", error);
      return res.status(500).json({ error: "Failed to fetch upcoming bills" });
    }
  });

  app.get(`${api}/bills/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const bill = await storage.getBillById(id);
      
      if (!bill) {
        return res.status(404).json({ message: "Bill not found" });
      }
      
      res.status(200).json(bill);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.put(`${api}/bills/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const { userId: _ignoredUserId, id: _ignoredId, ...billData } = req.body;
      const updatedBill = await storage.updateBill(id, billData);
      
      if (!updatedBill) {
        return res.status(404).json({ message: "Bill not found" });
      }
      
      res.status(200).json(updatedBill);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete(`${api}/bills/:id`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const success = await storage.deleteBill(id);
      
      if (!success) {
        return res.status(404).json({ message: "Bill not found" });
      }
      
      res.status(204).send();
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });



  app.post(`${api}/bills/:id/mark-paid`, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const updatedBill = await storage.markBillAsPaid(id);
      
      if (!updatedBill) {
        return res.status(404).json({ message: "Bill not found" });
      }
      
      res.status(200).json(updatedBill);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  // Transaction routes
  app.get(`${api}/transactions`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      
      const transactions = await storage.getTransactions(userId);
      res.status(200).json(transactions);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post(`${api}/transactions`, async (req: Request, res: Response) => {
    try {
      const transactionData = insertTransactionSchema.parse({ ...req.body, userId: req.session.userId! });
      const transaction = await storage.createTransaction(transactionData);
      res.status(201).json(transaction);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get(`${api}/transactions/recent`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const limit = parseInt(req.query.limit as string) || 5;
      
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      
      const transactions = await storage.getRecentTransactions(userId, limit);
      res.status(200).json(transactions);
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });
  
  app.get(`${api}/transactions/monthly`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const month = Number(req.query.month);
      const year = Number(req.query.year);

      const limit = req.query.limit !== undefined
        ? Number(req.query.limit)
        : 10;

      // Validate financial period and transaction limit
      if (
        !Number.isInteger(month) ||
        month < 1 ||
        month > 12 ||
        !Number.isInteger(year) ||
        year < 1900 ||
        year > 9999 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 1000
      ) {
        return res.status(400).json({
          message: "Invalid month, year or transaction limit"
        });
      }

      // Retrieve existing transactions and Vault history
      const [transactions, vaultHistory] = await Promise.all([
        storage.getMonthlyTransactions(
          userId, month, year
        ),
        storage.getMonthlyVaultTransactions(
          userId, month, year
        )
      ]);

      // Convert Vault history into display-only transactions
      const vaultDisplayTransactions = vaultHistory
        .filter(transaction =>
          transaction.type === "addition" ||
          transaction.type === "withdrawal" ||
          transaction.type === "return" ||
          transaction.type === "deletion_expense"
        )
        .map(transaction => {
          const isExpense =
            transaction.type === "withdrawal" ||
            transaction.type === "deletion_expense";

          let description = transaction.goalName;

          switch (transaction.type) {
            case "addition":
              description =
                `Vault contribution: ${transaction.goalName}`;
              break;

            case "withdrawal":
              description = transaction.purpose?.trim()
                ? `${transaction.goalName}: ${transaction.purpose.trim()}`
                : `Vault withdrawal: ${transaction.goalName}`;
              break;

            case "return":
              description = transaction.purpose?.trim()
                ? `Returned to savings: ${transaction.goalName} — ${transaction.purpose.trim()}`
                : `Returned to savings: ${transaction.goalName}`;
              break;

            case "deletion_expense":
              description =
                `Goal deletion expense: ${transaction.goalName}`;
              break;
          }

          return {
            id: -transaction.id,
            userId: transaction.userId,
            type: isExpense ? "expense" : "transfer",
            amount: transaction.amount,
            category: "Vault",
            description,
            date: transaction.date,
            isVaultTransaction: true,
            vaultTransactionType: transaction.type,
            goalId: transaction.goalId,
            goalName: transaction.goalName,
            purpose: transaction.purpose
          };
        });

      // Combine existing transactions and Vault activity
      const combinedTransactions = [
        ...transactions.map(transaction => ({
          ...transaction,
          isVaultTransaction: false,
          vaultTransactionType: null
        })),
        ...vaultDisplayTransactions
      ];

      // Sort all transaction sources before applying the limit
      const limitedTransactions = combinedTransactions
        .sort((a, b) => {
          const dateDifference =
            new Date(b.date).getTime() -
            new Date(a.date).getTime();

          return dateDifference || b.id - a.id;
        })
        .slice(0, limit);

      return res.status(200).json(limitedTransactions);

    } catch (error) {
      console.error(
        "Error fetching monthly transactions:",
        error
      );

      return res.status(500).json({
        message: "Error fetching monthly transactions"
      });
    }
  });

  // Enhanced Dashboard summary route with auto-calculated savings
  app.get(`${api}/dashboard/summary`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      
      // Get month and year from query params if provided, otherwise use current date
      // Determine the current month and year in IST
      const istNow = new Date(
        Date.now() + 330 * 60 * 1000
      );

      const month = req.query.month !== undefined
        ? Number(req.query.month)
        : istNow.getUTCMonth() + 1;

      const year = req.query.year !== undefined
        ? Number(req.query.year)
        : istNow.getUTCFullYear();

      // Validate the selected month and year
      if (
        !Number.isInteger(month) ||
        month < 1 ||
        month > 12 ||
        !Number.isInteger(year) ||
        year < 1900 ||
        year > 9999
      ) {
        return res.status(400).json({
          message: "Invalid month or year"
        });
      }
      
      console.log(`Getting dashboard summary for user ${userId}, month ${month}, year ${year}`);
      
      // Get total income for current month
      const totalIncome = await storage.getTotalIncome(userId, month, year);
      
      // Get regular expenses for the selected month
      const regularExpenses = await storage.getTotalExpenses(
        userId, month, year
      );
      
      // Get transactions for the selected month
      const monthlyTransactions = await storage.getMonthlyTransactions(
        userId, month, year
      );
      
      // Calculate actual bill payments
      const billPayments = monthlyTransactions
        .filter(transaction => transaction.type === "bill")
        .reduce((total, transaction) => total + transaction.amount, 0);
      
      // Get Vault transactions for the selected month
      const vaultHistory = await storage.getMonthlyVaultTransactions(
        userId, month, year
      );

      // Calculate expenses funded from Vault balances
      const vaultExpenses = vaultHistory
        .filter(transaction =>
          transaction.type === "withdrawal" ||
          transaction.type === "deletion_expense"
        )
        .reduce(
          (total, transaction) => total + transaction.amount, 0
        );

      // Include paid bills and Vault-funded expenses
      const totalExpenses =
        regularExpenses + billPayments + vaultExpenses;

      // Calculate available monthly savings
      const savings = await storage.getAvailableMonthlySavings(
        userId, month, year
      );
      
      console.log(`Financial summary:
        Total Income: ${totalIncome}
        Total Expenses: ${totalExpenses}
        Bill Payments: ${billPayments}
        Vault Expenses: ${vaultExpenses}
        Calculated Savings: ${savings}
      `);
      
      // Get all vault goals and sum up current amounts
      const vaultGoals = await storage.getVaultGoals(userId);
      const totalVault = vaultGoals.reduce((total, goal) => total + (goal.currentAmount || 0), 0);
      
      // Get all bills for the user
      const allBills = await storage.getBills(userId);
      
      // Get current date
      const now = new Date();
      const futureDate = new Date();
      futureDate.setDate(now.getDate() + 30);
      
      // Filter for upcoming bills (not paid, due date in future)
      const upcomingBills = allBills.filter(bill => {
        if (!bill.dueDate || bill.isPaid) return false;
        const dueDate = new Date(bill.dueDate);
        return dueDate >= now && dueDate <= futureDate;
      }).sort((a, b) => {
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      });
      
      // Calculate total upcoming bills
      const totalUpcomingBills = upcomingBills.reduce((total, bill) => {
        console.log(`Upcoming bill: ${bill.name}, amount: ${bill.amount}`);
        return total + bill.amount;
      }, 0);
      
      console.log(`Total upcoming bills amount: ${totalUpcomingBills} from ${upcomingBills.length} bills`);
      
      // Get recent transactions
      const recentTransactions = await storage.getRecentTransactions(userId, 5);
      
      // Get total debt information
      const debtsYouOwe = await storage.getOwedByUserDebts(userId);
      const debtsOwedToYou = await storage.getOwedToUserDebts(userId);
      
      // Total debt is the sum of all debts you owe
      const totalDebt = debtsYouOwe.reduce((total, debt) => total + debt.remainingAmount, 0);
      
      console.log(`Total debt: ${totalDebt} from ${debtsYouOwe.length} debts`);
      
      // Auto-update the savings record for this month
      await autoUpdateMonthlySavings(userId, month, year, savings);
      
      // Return all summary data
      res.status(200).json({
        totalIncome,
        totalExpenses,
        billPayments,
        savings,
        totalVault,
        totalUpcomingBills,
        totalDebt,
        upcomingBills,
        recentTransactions,
        vaultGoals
      });
    } catch (error) {
      console.error("Error generating dashboard summary:", error);
      res.status(400).json({ message: error.message });
    }
  });
  
  // Helper function to auto-update savings based on calculated amount
  async function autoUpdateMonthlySavings(userId: number, month: number, year: number, calculatedAmount: number) {
    try {
      // Convert 1-based month to 0-based month for JS Date
      const jsMonth = month - 1;
      
      // Get month name
      const monthNames = ["January", "February", "March", "April", "May", "June", 
                        "July", "August", "September", "October", "November", "December"];
      const monthName = monthNames[jsMonth];
      
      // Check if a savings record exists for this month
      const existingSavings = await storage.getMonthlySavings(userId, monthName, year);
      
      if (existingSavings) {
        // Update existing record with calculated amount
        const updatedSaving = await storage.updateSaving(existingSavings.id, {
          amount: calculatedAmount
        });
        console.log(`Updated savings for ${monthName} ${year} to ${calculatedAmount}`);
        return updatedSaving;
      } else {
        // Create new savings record
        const newSaving = await storage.createSaving({
          userId,
          month: monthName,
          year,
          amount: calculatedAmount,
          goal: null // No goal set initially
        });
        console.log(`Created new savings for ${monthName} ${year} with amount ${calculatedAmount}`);
        return newSaving;
      }
    } catch (error) {
      console.error("Error auto-updating savings:", error);
      // Don't throw - this is a background operation
      return null;
    }
  }

  // Create test data for demonstration
  app.post(`${api}/demo-data`, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }

      const existingIncomes = await storage.getIncomes(userId);
      const existingExpenses = await storage.getExpenses(userId);
      const existingGoals = await storage.getVaultGoals(userId);
      const existingBills = await storage.getBills(userId);

      if (
          existingIncomes.length > 0 ||
          existingExpenses.length > 0 ||
          existingGoals.length > 0 ||
          existingBills.length > 0
        ) {
          return res.status(200).json({
            message: "Demo data already exists or account contains data"
          });
        }
      
      const now = new Date(
        Date.now() + 330 * 60 * 1000
      );

      const currentMonth = now.getUTCMonth();
      const currentYear = now.getUTCFullYear();

      // Generate sample dates using IST calendar boundaries
      const demoDate = (
        year: number,
        month: number,
        day: number
      ) => new Date(
        Date.UTC(year, month, day) -
        330 * 60 * 1000
      );
      
      // Create sample incomes
      await storage.createIncome({
        userId,
        name: "Salary",
        amount: 42500,
        category: "Employment",
        date: demoDate(currentYear, currentMonth, 1),
        recurring: true,
        frequency: "monthly",
        notes: "Monthly salary"
      });
      
      // Create sample expenses
      await storage.createExpense({
        userId,
        name: "Grocery Shopping",
        amount: 85.40,
        category: "Food",
        date: demoDate(currentYear, currentMonth, 15),
        recurring: false,
        frequency: null,
        notes: "Weekly groceries"
      });
      
      await storage.createExpense({
        userId,
        name: "Netflix Subscription",
        amount: 14.99,
        category: "Entertainment",
        date: demoDate(currentYear, currentMonth, 10),
        recurring: true,
        frequency: "monthly",
        notes: "Monthly subscription"
      });
      
      await storage.createExpense({
        userId,
        name: "Dinner with Friends",
        amount: 65.20,
        category: "Dining",
        date: demoDate(currentYear, currentMonth, 8),
        recurring: false,
        frequency: null,
        notes: "Restaurant dinner"
      });
      
      // Create sample vault goals
      await storage.createVaultGoal({
        userId,
        name: "Emergency Fund",
        targetAmount: 10000,
        currentAmount: 3000,
        deadline: demoDate(currentYear + 1, 0, 1),
        notes: "Emergency fund for unexpected expenses"
      });
      
      await storage.createVaultGoal({
        userId,
        name: "Vacation Fund",
        targetAmount: 2500,
        currentAmount: 1800,
        deadline: demoDate(currentYear + 1, 7, 1),
        notes: "Summer vacation funds"
      });
      
      await storage.createVaultGoal({
        userId,
        name: "New Laptop",
        targetAmount: 1500,
        currentAmount: 900,
        deadline: demoDate(currentYear, currentMonth + 3, 1),
        notes: "Saving for a new laptop"
      });
      
      // Create sample bills
      await storage.createBill({
        userId,
        name: "Internet Bill",
        amount: 59.99,
        dueDate: demoDate(currentYear, currentMonth, now.getUTCDate() + 2),
        category: "Utilities",
        recurring: true,
        frequency: "monthly",
        isPaid: false,
        reminderDays: 3,
        autoPayment: false,
        notes: "Monthly internet bill"
      });
      
      await storage.createBill({
        userId,
        name: "Credit Card Payment",
        amount: 350,
        dueDate: demoDate(currentYear, currentMonth, now.getUTCDate() + 5),
        category: "Finance",
        recurring: true,
        frequency: "monthly",
        isPaid: false,
        reminderDays: 5,
        autoPayment: false,
        notes: "Monthly credit card payment"
      });
      
      await storage.createBill({
        userId,
        name: "Phone Bill",
        amount: 45,
        dueDate: demoDate(currentYear, currentMonth, now.getUTCDate() + 8),
        category: "Utilities",
        recurring: true,
        frequency: "monthly",
        isPaid: false,
        reminderDays: 3,
        autoPayment: false,
        notes: "Monthly phone bill"
      });
      
      await storage.createBill({
        userId,
        name: "Car Loan EMI",
        amount: 275.50,
        dueDate: demoDate(currentYear, currentMonth, now.getUTCDate() + 12),
        category: "Loans",
        recurring: true,
        frequency: "monthly",
        isPaid: false,
        reminderDays: 5,
        autoPayment: false,
        notes: "Monthly car loan payment"
      });
      
      // Debt section removed
      
      res.status(200).json({ message: "Demo data created successfully" });
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  });
  


  const httpServer = createServer(app);
  return httpServer;
}




























































































































































































    
