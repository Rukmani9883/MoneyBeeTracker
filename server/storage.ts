import {
  users, User, InsertUser,
  incomes, Income, InsertIncome,
  expenses, Expense, InsertExpense, 
  savings, Saving, InsertSaving,
  vaultGoals, VaultGoal, InsertVaultGoal,
  vaultTransactions, VaultTransaction,
  debts, Debt, InsertDebt,
  bills, Bill, InsertBill,
  transactions, Transaction, InsertTransaction
} from "@shared/schema";
import { eq, and, gte, lte, lt, desc, asc, count } from "drizzle-orm";
import { db } from "./db";

export interface IStorage {
  // Users
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;

  // Income
  getIncomes(userId: number): Promise<Income[]>;
  getIncomeById(id: number): Promise<Income | undefined>;
  createIncome(income: InsertIncome): Promise<Income>;
  updateIncome(id: number, income: Partial<InsertIncome>): Promise<Income | undefined>;
  deleteIncome(id: number): Promise<boolean>;
  getMonthlyIncome(userId: number, month: number, year: number): Promise<Income[]>;
  getTotalIncome(userId: number, month: number, year: number): Promise<number>;

  // Expenses
  getExpenses(userId: number): Promise<Expense[]>;
  getExpenseById(id: number): Promise<Expense | undefined>;
  createExpense(expense: InsertExpense): Promise<Expense>;
  updateExpense(id: number, expense: Partial<InsertExpense>): Promise<Expense | undefined>;
  deleteExpense(id: number): Promise<boolean>;
  getMonthlyExpenses(userId: number, month: number, year: number): Promise<Expense[]>;
  getTotalExpenses(userId: number, month: number, year: number): Promise<number>;

  // Savings
  getSavings(userId: number): Promise<Saving[]>;
  getSavingById(id: number): Promise<Saving | undefined>;
  createSaving(saving: InsertSaving): Promise<Saving>;
  updateSaving(id: number, saving: Partial<InsertSaving>): Promise<Saving | undefined>;
  deleteSaving(id: number): Promise<boolean>;
  getMonthlySavings(userId: number, month: string, year: number): Promise<Saving | undefined>;
  getYearlySavings(userId: number, year: number): Promise<Saving[]>;

  // Vault Goals
  getVaultGoals(userId: number): Promise<VaultGoal[]>;
  getVaultGoalById(id: number): Promise<VaultGoal | undefined>;
  createVaultGoal(goal: InsertVaultGoal): Promise<VaultGoal>;
  updateVaultGoal(id: number, goal: Partial<InsertVaultGoal>): Promise<VaultGoal | undefined>;
  deleteVaultGoal(
    id: number,
    action?: "return" | "expense"
  ): Promise<boolean>;

  addFundsToGoal(
    id: number,
    amount: number
  ): Promise<VaultGoal | undefined>;

  withdrawFundsFromGoal(
    id: number,
    amount: number,
    purpose?: string,
    destination?: "expense" | "return"
  ): Promise<VaultGoal | undefined>;

  // Debts
  getDebts(userId: number): Promise<Debt[]>;
  getDebtById(id: number): Promise<Debt | undefined>;
  createDebt(debt: InsertDebt): Promise<Debt>;
  updateDebt(id: number, debt: Partial<InsertDebt>): Promise<Debt | undefined>;
  deleteDebt(id: number): Promise<boolean>;
  getOwedByUserDebts(userId: number): Promise<Debt[]>;
  getOwedToUserDebts(userId: number): Promise<Debt[]>;

  // Bills
  getBills(userId: number): Promise<Bill[]>;
  getBillById(id: number): Promise<Bill | undefined>;
  createBill(bill: InsertBill): Promise<Bill>;
  updateBill(id: number, bill: Partial<InsertBill>): Promise<Bill | undefined>;
  deleteBill(id: number): Promise<boolean>;
  getUpcomingBills(userId: number, daysAhead: number): Promise<Bill[]>;
  markBillAsPaid(id: number): Promise<Bill | undefined>;
  getUnpaidBills(userId: number): Promise<Bill[]>;
  getBillsForMonth(userId: number, month: number, year: number): Promise<Bill[]>;

  // Transactions
  getTransactions(userId: number): Promise<Transaction[]>;
  getTransactionById(id: number): Promise<Transaction | undefined>;
  createTransaction(transaction: InsertTransaction): Promise<Transaction>;
  getRecentTransactions(userId: number, limit: number): Promise<Transaction[]>;
  getMonthlyTransactions(userId: number, month: number, year: number): Promise<Transaction[]>;
  
  // Data Management
  clearAllData(userId: number): Promise<boolean>;
}

export class MemStorage implements IStorage {
  private users: Map<number, User>;
  private incomes: Map<number, Income>;
  private expenses: Map<number, Expense>;
  private savings: Map<number, Saving>;
  private vaultGoals: Map<number, VaultGoal>;
  private debts: Map<number, Debt>;
  private bills: Map<number, Bill>;
  private transactions: Map<number, Transaction>;
  
  private userId: number;
  private incomeId: number;
  private expenseId: number;
  private savingId: number;
  private vaultGoalId: number;
  private debtId: number;
  private billId: number;
  private transactionId: number;

  constructor() {
    this.users = new Map();
    this.incomes = new Map();
    this.expenses = new Map();
    this.savings = new Map();
    this.vaultGoals = new Map();
    this.debts = new Map();
    this.bills = new Map();
    this.transactions = new Map();
    
    this.userId = 1;
    this.incomeId = 1;
    this.expenseId = 1;
    this.savingId = 1;
    this.vaultGoalId = 1;
    this.debtId = 1;
    this.billId = 1;
    this.transactionId = 1;

    // Create a test user
    this.createUser({
      username: "testuser",
      password: "password123",
      name: "Alex Johnson",
      email: "alex@example.com"
    });
  }

  // User methods
  async getUser(id: number): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = this.userId++;
    const now = new Date();
    const user: User = { ...insertUser, id, createdAt: now };
    this.users.set(id, user);
    return user;
  }

  // Income methods
  async getIncomes(userId: number): Promise<Income[]> {
    return Array.from(this.incomes.values())
      .filter(income => income.userId === userId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  async getIncomeById(id: number): Promise<Income | undefined> {
    return this.incomes.get(id);
  }

  async createIncome(insertIncome: InsertIncome): Promise<Income> {
    const id = this.incomeId++;
    const income: Income = { ...insertIncome, id };
    this.incomes.set(id, income);
    
    // Create a transaction record for this income
    await this.createTransaction({
      userId: income.userId,
      type: "income",
      amount: income.amount,
      description: income.name,
      date: income.date,
      category: income.category,
      sourceId: null,
      destinationId: null
    });
    
    return income;
  }

  async updateIncome(id: number, incomeUpdate: Partial<InsertIncome>): Promise<Income | undefined> {
    const existingIncome = this.incomes.get(id);
    if (!existingIncome) return undefined;
    
    const updatedIncome = { ...existingIncome, ...incomeUpdate };
    this.incomes.set(id, updatedIncome);
    return updatedIncome;
  }

  async deleteIncome(id: number): Promise<boolean> {
    const income = this.incomes.get(id);
    if (!income) return false;

    // Delete all related transactions
    await this.deleteRelatedTransactions(income.userId, "income", income.name);
    
    return this.incomes.delete(id);
  }
  
  // Helper method to delete transactions related to an income/expense/debt record
  private async deleteRelatedTransactions(
    userId: number, 
    type: string, 
    description: string,
    sourceId?: number
  ): Promise<void> {
    const transactionsToRemove: number[] = [];
    
    this.transactions.forEach((transaction, transactionId) => {
      // Case 1: Match by sourceId if provided (most precise)
      if (sourceId && transaction.sourceId === sourceId) {
        transactionsToRemove.push(transactionId);
        return;
      }
      
      // Case 2: Match by user, type and description containing the specific term
      if (
        transaction.userId === userId &&
        transaction.type === type &&
        (
          transaction.description === description ||
          (transaction.description && description && transaction.description.includes(description)) ||
          (description && transaction.description && description.includes(transaction.description))
        )
      ) {
        transactionsToRemove.push(transactionId);
        return;
      }
    });
    
    console.log(`Removing ${transactionsToRemove.length} related transactions for ${description}`);
    
    for (const transactionId of transactionsToRemove) {
      this.transactions.delete(transactionId);
    }
  }

  async getMonthlyIncome(userId: number, month: number, year: number): Promise<Income[]> {
    return Array.from(this.incomes.values())
      .filter(income => {
        const date = new Date(income.date);
        return income.userId === userId && 
               date.getMonth() === month && 
               date.getFullYear() === year;
      });
  }

  async getTotalIncome(userId: number, month: number, year: number): Promise<number> {
    const monthlyIncomes = await this.getMonthlyIncome(userId, month, year);
    return monthlyIncomes.reduce((total, income) => total + income.amount, 0);
  }

  // Expense methods
  async getExpenses(userId: number): Promise<Expense[]> {
    return Array.from(this.expenses.values())
      .filter(expense => expense.userId === userId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  async getExpenseById(id: number): Promise<Expense | undefined> {
    return this.expenses.get(id);
  }

  async createExpense(insertExpense: InsertExpense): Promise<Expense> {
    const id = this.expenseId++;
    const expense: Expense = { ...insertExpense, id };
    this.expenses.set(id, expense);
    
    // Create a transaction record for this expense
    await this.createTransaction({
      userId: expense.userId,
      type: "expense",
      amount: expense.amount,
      description: expense.name,
      date: expense.date,
      category: expense.category,
      sourceId: null,
      destinationId: null
    });
    
    return expense;
  }

  async updateExpense(id: number, expenseUpdate: Partial<InsertExpense>): Promise<Expense | undefined> {
    const existingExpense = this.expenses.get(id);
    if (!existingExpense) return undefined;
    
    const updatedExpense = { ...existingExpense, ...expenseUpdate };
    this.expenses.set(id, updatedExpense);
    return updatedExpense;
  }

  async deleteExpense(id: number): Promise<boolean> {
    const expense = this.expenses.get(id);
    if (!expense) return false;

    // Delete all related transactions
    await this.deleteRelatedTransactions(expense.userId, "expense", expense.name);
    
    return this.expenses.delete(id);
  }

  async getMonthlyExpenses(userId: number, month: number, year: number): Promise<Expense[]> {
    return Array.from(this.expenses.values())
      .filter(expense => {
        const date = new Date(expense.date);
        return expense.userId === userId && 
               date.getMonth() === month && 
               date.getFullYear() === year;
      });
  }

  async getTotalExpenses(userId: number, month: number, year: number): Promise<number> {
    const monthlyExpenses = await this.getMonthlyExpenses(userId, month, year);
    return monthlyExpenses.reduce((total, expense) => total + expense.amount, 0);
  }

  // Savings methods
  async getSavings(userId: number): Promise<Saving[]> {
    return Array.from(this.savings.values())
      .filter(saving => saving.userId === userId)
      .sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        // Sort by month name (assuming month is stored as "January", "February", etc.)
        const months = ['January', 'February', 'March', 'April', 'May', 'June', 
                       'July', 'August', 'September', 'October', 'November', 'December'];
        return months.indexOf(b.month) - months.indexOf(a.month);
      });
  }

  async getSavingById(id: number): Promise<Saving | undefined> {
    return this.savings.get(id);
  }

  async createSaving(insertSaving: InsertSaving): Promise<Saving> {
    const id = this.savingId++;
    const saving: Saving = { ...insertSaving, id };
    this.savings.set(id, saving);
    return saving;
  }

  async updateSaving(id: number, savingUpdate: Partial<InsertSaving>): Promise<Saving | undefined> {
    const existingSaving = this.savings.get(id);
    if (!existingSaving) return undefined;
    
    const updatedSaving = { ...existingSaving, ...savingUpdate };
    this.savings.set(id, updatedSaving);
    return updatedSaving;
  }

  async deleteSaving(id: number): Promise<boolean> {
    return this.savings.delete(id);
  }

  async getMonthlySavings(userId: number, month: string, year: number): Promise<Saving | undefined> {
    return Array.from(this.savings.values())
      .find(saving => 
        saving.userId === userId && 
        saving.month === month && 
        saving.year === year
      );
  }

  async getYearlySavings(userId: number, year: number): Promise<Saving[]> {
    return Array.from(this.savings.values())
      .filter(saving => 
        saving.userId === userId && 
        saving.year === year
      );
  }

  // Vault Goal methods
  async getVaultGoals(userId: number): Promise<VaultGoal[]> {
    return Array.from(this.vaultGoals.values())
      .filter(goal => goal.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async getVaultGoalById(id: number): Promise<VaultGoal | undefined> {
    return this.vaultGoals.get(id);
  }

  async createVaultGoal(insertGoal: InsertVaultGoal): Promise<VaultGoal> {
    const id = this.vaultGoalId++;
    const now = new Date();
    const goal: VaultGoal = { ...insertGoal, id, createdAt: now };
    this.vaultGoals.set(id, goal);
    return goal;
  }

  async updateVaultGoal(id: number, goalUpdate: Partial<InsertVaultGoal>): Promise<VaultGoal | undefined> {
    const existingGoal = this.vaultGoals.get(id);
    if (!existingGoal) return undefined;
    
    const updatedGoal = { ...existingGoal, ...goalUpdate };
    this.vaultGoals.set(id, updatedGoal);
    return updatedGoal;
  }

  async deleteVaultGoal(id: number): Promise<boolean> {
    return this.vaultGoals.delete(id);
  }

  async addFundsToGoal(id: number, amount: number): Promise<VaultGoal | undefined> {
    const goal = this.vaultGoals.get(id);
    if (!goal) return undefined;
    
    const updatedGoal = { 
      ...goal, 
      currentAmount: goal.currentAmount + amount 
    };
    this.vaultGoals.set(id, updatedGoal);
    
    // Create a transaction for this transfer
    await this.createTransaction({
      userId: goal.userId,
      type: "transfer",
      sourceId: null,
      destinationId: id,
      amount: amount,
      description: `Added funds to ${goal.name}`,
      date: new Date(),
      category: "savings"
    });
    
    return updatedGoal;
  }

  async withdrawFundsFromGoal(id: number, amount: number): Promise<VaultGoal | undefined> {
    const goal = this.vaultGoals.get(id);
    if (!goal || goal.currentAmount < amount) return undefined;
    
    const updatedGoal = { 
      ...goal, 
      currentAmount: goal.currentAmount - amount 
    };
    this.vaultGoals.set(id, updatedGoal);
    
    // Create a transaction for this withdrawal
    await this.createTransaction({
      userId: goal.userId,
      type: "transfer",
      sourceId: id,
      destinationId: null,
      amount: amount,
      description: `Withdrew funds from ${goal.name}`,
      date: new Date(),
      category: "withdrawal"
    });
    
    return updatedGoal;
  }

  // Debt Methods
  async getDebts(userId: number): Promise<Debt[]> {
    return Array.from(this.debts.values())
      .filter(debt => debt.userId === userId)
      .sort((a, b) => {
        // Sort by due date if available
        if (a.dueDate && b.dueDate) {
          return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        } else if (a.dueDate) {
          return -1;
        } else if (b.dueDate) {
          return 1;
        }
        // Otherwise sort by name
        return a.name.localeCompare(b.name);
      });
  }

  async getDebtById(id: number): Promise<Debt | undefined> {
    return this.debts.get(id);
  }

  async createDebt(insertDebt: InsertDebt): Promise<Debt> {
    const id = this.debtId++;
    const debt: Debt = { ...insertDebt, id };
    this.debts.set(id, debt);
    
    // Create a transaction record for this debt
    await this.createTransaction({
      userId: debt.userId,
      type: debt.isOwedByUser ? "debt" : "credit",
      amount: debt.totalAmount,
      description: debt.name,
      date: new Date(),
      category: debt.category || null,
      sourceId: id,
      destinationId: null
    });
    
    return debt;
  }

  async updateDebt(id: number, debtUpdate: Partial<InsertDebt>): Promise<Debt | undefined> {
    const existingDebt = this.debts.get(id);
    if (!existingDebt) return undefined;
    
    const updatedDebt = { ...existingDebt, ...debtUpdate };
    this.debts.set(id, updatedDebt);
    return updatedDebt;
  }

  async deleteDebt(id: number): Promise<boolean> {
    const debt = this.debts.get(id);
    if (!debt) return false;

    // Delete all related transactions
    await this.deleteRelatedTransactions(debt.userId, debt.isOwedByUser ? "debt" : "credit", debt.name, id);
    
    return this.debts.delete(id);
  }

  async getOwedByUserDebts(userId: number): Promise<Debt[]> {
    return Array.from(this.debts.values())
      .filter(debt => debt.userId === userId && debt.isOwedByUser === true);
  }

  async getOwedToUserDebts(userId: number): Promise<Debt[]> {
    return Array.from(this.debts.values())
      .filter(debt => debt.userId === userId && debt.isOwedByUser === false);
  }

  // Bill methods
  async getBills(userId: number): Promise<Bill[]> {
    return Array.from(this.bills.values())
      .filter(bill => bill.userId === userId)
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  }

  async getBillById(id: number): Promise<Bill | undefined> {
    return this.bills.get(id);
  }

  async createBill(insertBill: InsertBill): Promise<Bill> {
    const id = this.billId++;
    const bill: Bill = { ...insertBill, id };
    this.bills.set(id, bill);
    return bill;
  }

  async updateBill(id: number, billUpdate: Partial<InsertBill>): Promise<Bill | undefined> {
    const existingBill = this.bills.get(id);
    if (!existingBill) return undefined;
    
    const isNameChanged = billUpdate.name && billUpdate.name !== existingBill.name;
    const isAmountChanged = billUpdate.amount && billUpdate.amount !== existingBill.amount;
    
    // If name changed, we need to update related transactions
    if (isNameChanged || isAmountChanged) {
      try {
        // First, find and delete any related transactions for the old bill
        await this.deleteRelatedTransactions(existingBill.userId, "bill", existingBill.name);
        
        // Then create a new transaction for the updated bill if it's marked as paid
        if (billUpdate.isPaid || existingBill.isPaid) {
          const transactionAmount = billUpdate.amount || existingBill.amount;
          const transactionName = billUpdate.name || existingBill.name;
          
          await this.createTransaction({
            userId: existingBill.userId,
            date: new Date(),
            amount: transactionAmount,
            type: "expense",
            category: "Bills",
            description: `Bill payment: ${transactionName}`,
            sourceId: id,
            destinationId: null
          });
        }
      } catch (err) {
        console.error("Error updating bill transactions:", err);
      }
    }
    
    const updatedBill = { ...existingBill, ...billUpdate };
    this.bills.set(id, updatedBill);
    return updatedBill;
  }

  async deleteBill(id: number): Promise<boolean> {
    const bill = this.bills.get(id);
    if (!bill) return false;

    // Delete all related transactions - use both sourceId and name for completeness
    await this.deleteRelatedTransactions(bill.userId, "expense", `Bill payment: ${bill.name}`, id);
    await this.deleteRelatedTransactions(bill.userId, "bill", bill.name, id);
    
    // Additional logging for troubleshooting
    console.log(`Deleting bill: ${id} - ${bill.name}`);
    
    return this.bills.delete(id);
  }

  async getUpcomingBills(userId: number, daysAhead: number): Promise<Bill[]> {
    const now = new Date();
    const futureDate = new Date();
    futureDate.setDate(now.getDate() + daysAhead);
    
    return Array.from(this.bills.values())
      .filter(bill => {
        const dueDate = new Date(bill.dueDate);
        return bill.userId === userId && 
              !bill.isPaid && 
              dueDate >= now && 
              dueDate <= futureDate;
      })
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  }

  async markBillAsPaid(id: number): Promise<Bill | undefined> {
    const bill = this.bills.get(id);
    if (!bill) return undefined;
    
    // If already paid, don't create duplicate transactions
    if (bill.isPaid) {
      return bill;
    }
    
    const updatedBill = { ...bill, isPaid: true };
    this.bills.set(id, updatedBill);
    
    // First check if a transaction already exists for this bill
    let existingTransaction = false;
    this.transactions.forEach((transaction) => {
      if (transaction.sourceId === id) {
        existingTransaction = true;
      }
    });
    
    if (!existingTransaction) {
      console.log(`Creating transaction for bill payment: ${bill.name} (id: ${id})`);
      
      // Create a transaction record for the bill payment with the bill ID as source
      await this.createTransaction({
        userId: bill.userId,
        date: new Date(),
        type: "expense",
        amount: bill.amount,
        category: bill.category || "Bills",
        description: `Bill payment: ${bill.name}`,
        sourceId: id,  // Use bill ID as source for future reference
        destinationId: null
      });
    }
    
    return updatedBill;
  }

  async getUnpaidBills(userId: number): Promise<Bill[]> {
    return Array.from(this.bills.values())
      .filter(bill => 
        bill.userId === userId && 
        !bill.isPaid
      )
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  }
  
  async getBillsForMonth(userId: number, month: number, year: number): Promise<Bill[]> {
    // Create date range for the specified month (month is 1-indexed in params but 0-indexed in JS Date)
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0); // Last day of the month
    
    return Array.from(this.bills.values())
      .filter(bill => {
        const dueDate = new Date(bill.dueDate);
        return bill.userId === userId && 
               dueDate >= startDate && 
               dueDate <= endDate;
      })
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  }

  // Transaction methods
  async getTransactions(userId: number): Promise<Transaction[]> {
    return Array.from(this.transactions.values())
      .filter(transaction => transaction.userId === userId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  async getTransactionById(id: number): Promise<Transaction | undefined> {
    return this.transactions.get(id);
  }

  async createTransaction(insertTransaction: InsertTransaction): Promise<Transaction> {
    const id = this.transactionId++;
    const transaction: Transaction = { ...insertTransaction, id };
    this.transactions.set(id, transaction);
    return transaction;
  }

  async getRecentTransactions(userId: number, limit: number): Promise<Transaction[]> {
    return Array.from(this.transactions.values())
      .filter(transaction => transaction.userId === userId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, limit);
  }
  
  async getMonthlyTransactions(userId: number, month: number, year: number): Promise<Transaction[]> {
    // Create date range for the specified month (month is 1-indexed in params but 0-indexed in JS Date)
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0); // Last day of the month
    
    // Get existing transactions for this month
    const existingTransactions = Array.from(this.transactions.values())
      .filter(transaction => {
        const transactionDate = new Date(transaction.date);
        return transaction.userId === userId && 
               transactionDate >= startDate && 
               transactionDate <= endDate;
      });
    
    // Get incomes for this month and convert to transaction format
    const incomeTransactions = Array.from(this.incomes.values())
      .filter(income => {
        const incomeDate = new Date(income.date);
        return income.userId === userId && 
               incomeDate >= startDate && 
               incomeDate <= endDate;
      })
      .map(income => {
        // Check if this income already has a transaction record
        const existingTransaction = existingTransactions.find(
          t => t.type === 'income' && t.sourceId === income.id
        );
        
        // Only include if no matching transaction exists
        if (!existingTransaction) {
          return {
            id: -income.id, // Temporary negative ID to avoid collisions
            userId: income.userId,
            type: 'income',
            sourceId: income.id,
            destinationId: null,
            amount: income.amount,
            description: income.name,
            date: income.date,
            category: income.category,
          } as Transaction;
        }
        return null;
      })
      .filter(Boolean) as Transaction[];
    
    // Get expenses for this month and convert to transaction format
    const expenseTransactions = Array.from(this.expenses.values())
      .filter(expense => {
        const expenseDate = new Date(expense.date);
        return expense.userId === userId && 
               expenseDate >= startDate && 
               expenseDate <= endDate;
      })
      .map(expense => {
        // Check if this expense already has a transaction record
        const existingTransaction = existingTransactions.find(
          t => t.type === 'expense' && t.sourceId === expense.id
        );
        
        // Only include if no matching transaction exists
        if (!existingTransaction) {
          return {
            id: -expense.id - 1000000, // Temporary negative ID to avoid collisions
            userId: expense.userId,
            type: 'expense',
            sourceId: expense.id,
            destinationId: null,
            amount: expense.amount,
            description: expense.name,
            date: expense.date,
            category: expense.category,
          } as Transaction;
        }
        return null;
      })
      .filter(Boolean) as Transaction[];
    
    // Get bills due this month that are paid and convert to transaction format
    const billTransactions = Array.from(this.bills.values())
      .filter(bill => {
        const billDate = new Date(bill.dueDate);
        return bill.userId === userId && 
               billDate >= startDate && 
               billDate <= endDate &&
               bill.isPaid === true;
      })
      .map(bill => {
        // Check if this bill already has a transaction record
        const existingTransaction = existingTransactions.find(
          t => t.type === 'expense' && t.sourceId === bill.id && t.category === 'bill'
        );
        
        // Only include if no matching transaction exists
        if (!existingTransaction) {
          return {
            id: -bill.id - 2000000, // Temporary negative ID to avoid collisions
            userId: bill.userId,
            type: 'expense',
            sourceId: bill.id,
            destinationId: null,
            amount: bill.amount,
            description: bill.name,
            date: bill.dueDate, // Use due date as transaction date for paid bills
            category: 'bill',
          } as Transaction;
        }
        return null;
      })
      .filter(Boolean) as Transaction[];
    
    // Debt module has been removed
    
    // Combine all transactions and sort by date (newest first)
    const allTransactions = [
      ...existingTransactions,
      ...incomeTransactions,
      ...expenseTransactions,
      ...billTransactions
    ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    
    return allTransactions;
  }

  async clearAllData(userId: number): Promise<boolean> {
    try {
      // Delete all transactions for this user
      const transactionIdsToDelete: number[] = [];
      this.transactions.forEach((transaction, id) => {
        if (transaction.userId === userId) {
          transactionIdsToDelete.push(id);
        }
      });
      transactionIdsToDelete.forEach(id => this.transactions.delete(id));
      
      // Delete all incomes for this user
      const incomeIdsToDelete: number[] = [];
      this.incomes.forEach((income, id) => {
        if (income.userId === userId) {
          incomeIdsToDelete.push(id);
        }
      });
      incomeIdsToDelete.forEach(id => this.incomes.delete(id));
      
      // Delete all expenses for this user
      const expenseIdsToDelete: number[] = [];
      this.expenses.forEach((expense, id) => {
        if (expense.userId === userId) {
          expenseIdsToDelete.push(id);
        }
      });
      expenseIdsToDelete.forEach(id => this.expenses.delete(id));
      
      // Delete all savings for this user
      const savingIdsToDelete: number[] = [];
      this.savings.forEach((saving, id) => {
        if (saving.userId === userId) {
          savingIdsToDelete.push(id);
        }
      });
      savingIdsToDelete.forEach(id => this.savings.delete(id));
      
      // Delete all vault goals for this user
      const vaultGoalIdsToDelete: number[] = [];
      this.vaultGoals.forEach((goal, id) => {
        if (goal.userId === userId) {
          vaultGoalIdsToDelete.push(id);
        }
      });
      vaultGoalIdsToDelete.forEach(id => this.vaultGoals.delete(id));
      
      // Debt module has been removed
      
      // Delete all bills for this user
      const billIdsToDelete: number[] = [];
      this.bills.forEach((bill, id) => {
        if (bill.userId === userId) {
          billIdsToDelete.push(id);
        }
      });
      billIdsToDelete.forEach(id => this.bills.delete(id));
      
      return true;
    } catch (error) {
      console.error('Error clearing user data:', error);
      return false;
    }
  }
}

// Create a DatabaseStorage implementation
export class DatabaseStorage implements IStorage {
  // User operations
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  // Income operations
  async getIncomes(userId: number): Promise<Income[]> {
    return db.select().from(incomes).where(eq(incomes.userId, userId));
  }

  async getIncomeById(id: number): Promise<Income | undefined> {
    const [income] = await db.select().from(incomes).where(eq(incomes.id, id));
    return income;
  }

  async createIncome(insertIncome: InsertIncome): Promise<Income> {
    const [income] = await db.insert(incomes).values(insertIncome).returning();
    
    // Create a transaction record for this income
    await this.createTransaction({
      userId: income.userId,
      type: "income",
      amount: income.amount,
      description: income.name,
      date: income.date,
      category: income.category,
      sourceId: income.id,
      destinationId: null
    });
    
    return income;
  }

  async updateIncome(id: number, incomeUpdate: Partial<InsertIncome>): Promise<Income | undefined> {
    return db.transaction(async (tx) => {
      const [updatedIncome] = await tx
        .update(incomes)
        .set(incomeUpdate)
        .where(eq(incomes.id, id))
        .returning();

      if (!updatedIncome) return undefined;

      // Synchronize the related transaction
      await tx
        .update(transactions)
        .set({
          amount: updatedIncome.amount,
          description: updatedIncome.name,
          date: updatedIncome.date,
          category: updatedIncome.category
        })
        .where(
          and(
            eq(transactions.userId, updatedIncome.userId),
            eq(transactions.type, "income"),
            eq(transactions.sourceId, id)
          )
        );
  
      return updatedIncome;
    });
  }

  async deleteIncome(id: number): Promise<boolean> {
    try {
      // Get the income to verify it exists and get its information
      const [income] = await db
        .select()
        .from(incomes)
        .where(eq(incomes.id, id));
        
      if (!income) {
        return false;
      }
      
      // Execute in a transaction to ensure both deletes work together
      await db.transaction(async (tx) => {
        // Delete any related transactions with this income ID as sourceId
        await tx
          .delete(transactions)
          .where(
            and(
              eq(transactions.type, 'income'),
              eq(transactions.sourceId, id)
            )
          );
          
        // Delete the income entry
        await tx
          .delete(incomes)
          .where(eq(incomes.id, id));
      });
      
      return true;
    } catch (error) {
      console.error("Error deleting income:", error);
      return false;
    }
  }

  async getMonthlyIncome(userId: number, month: number, year: number): Promise<Income[]> {
    const IST_OFFSET = 330 * 60 * 1000;
    
    const startDate = new Date(
      Date.UTC(year, month - 1, 1) - IST_OFFSET
    );
    
    const endDate = new Date(
      Date.UTC(year, month, 1) - IST_OFFSET
    );
    
    return db
      .select()
      .from(incomes)
      .where(
        and(
          eq(incomes.userId, userId),
          gte(incomes.date, startDate),
          lt(incomes.date, endDate)
        )
      );
  }

  async getTotalIncome(userId: number, month: number, year: number): Promise<number> {
    const monthlyIncomes = await this.getMonthlyIncome(userId, month, year);
    return monthlyIncomes.reduce((total, income) => total + income.amount, 0);
  }

  // Expenses operations
  async getExpenses(userId: number): Promise<Expense[]> {
    return db.select().from(expenses).where(eq(expenses.userId, userId));
  }

  async getExpenseById(id: number): Promise<Expense | undefined> {
    const [expense] = await db.select().from(expenses).where(eq(expenses.id, id));
    return expense;
  }

  async createExpense(insertExpense: InsertExpense): Promise<Expense> {
    const [expense] = await db.insert(expenses).values(insertExpense).returning();
    
    // Create a transaction record for this expense
    await this.createTransaction({
      userId: expense.userId,
      type: "expense",
      amount: expense.amount,
      description: expense.name,
      date: expense.date,
      category: expense.category,
      sourceId: expense.id,
      destinationId: null
    });
    
    return expense;
  }

  async updateExpense(id: number, expenseUpdate: Partial<InsertExpense>): Promise<Expense | undefined> {
    return db.transaction(async (tx) => {
      const [updatedExpense] = await tx
        .update(expenses)
        .set(expenseUpdate)
        .where(eq(expenses.id, id))
        .returning();
  
      if (!updatedExpense) return undefined;
  
      // Synchronize the related transaction
      await tx
        .update(transactions)
        .set({
          amount: updatedExpense.amount,
          description: updatedExpense.name,
          date: updatedExpense.date,
          category: updatedExpense.category
        })
        .where(
          and(
            eq(transactions.userId, updatedExpense.userId),
            eq(transactions.type, "expense"),
            eq(transactions.sourceId, id)
          )
        );
  
      return updatedExpense;
    });
  }

  async deleteExpense(id: number): Promise<boolean> {
    try {
      // Get the expense to verify it exists and get its information
      const [expense] = await db
        .select()
        .from(expenses)
        .where(eq(expenses.id, id));
        
      if (!expense) {
        return false;
      }
      
      // Execute in a transaction to ensure both deletes work together
      await db.transaction(async (tx) => {
        // Delete any related transactions with this expense ID as sourceId
        await tx
          .delete(transactions)
          .where(
            and(
              eq(transactions.type, 'expense'),
              eq(transactions.sourceId, id)
            )
          );
          
        // Delete the expense entry
        await tx
          .delete(expenses)
          .where(eq(expenses.id, id));
      });
      
      return true;
    } catch (error) {
      console.error("Error deleting expense:", error);
      return false;
    }
  }

  async getMonthlyExpenses(userId: number, month: number, year: number): Promise<Expense[]> {
    const IST_OFFSET = 330 * 60 * 1000;
    
    const startDate = new Date(
      Date.UTC(year, month - 1, 1) - IST_OFFSET
    );
    
    const endDate = new Date(
      Date.UTC(year, month, 1) - IST_OFFSET
    );
    
    return db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.userId, userId),
          gte(expenses.date, startDate),
          lt(expenses.date, endDate)
        )
      );
  }

  async getTotalExpenses(userId: number, month: number, year: number): Promise<number> {
    const monthlyExpenses = await this.getMonthlyExpenses(userId, month, year);
    return monthlyExpenses.reduce((total, expense) => total + expense.amount, 0);
  }

  // Savings operations
  async getSavings(userId: number): Promise<Saving[]> {
    return db.select().from(savings).where(eq(savings.userId, userId));
  }

  async getSavingById(id: number): Promise<Saving | undefined> {
    const [saving] = await db.select().from(savings).where(eq(savings.id, id));
    return saving;
  }

  async createSaving(insertSaving: InsertSaving): Promise<Saving> {
    const [saving] = await db
      .insert(savings)
      .values(insertSaving)
      .onConflictDoUpdate({
        target: [
          savings.userId,
          savings.month,
          savings.year
        ],
        set: {
          amount: insertSaving.amount,
          ...(insertSaving.goal != null
            ? { goal: insertSaving.goal }
            : {})
        }
      })
      .returning();
  
    return saving;
  }

  async updateSaving(id: number, savingUpdate: Partial<InsertSaving>): Promise<Saving | undefined> {
    const [updatedSaving] = await db
      .update(savings)
      .set(savingUpdate)
      .where(eq(savings.id, id))
      .returning();
    return updatedSaving;
  }

  async deleteSaving(id: number): Promise<boolean> {
    try {
      // Get the saving to verify it exists and get its information
      const [saving] = await db
        .select()
        .from(savings)
        .where(eq(savings.id, id));
        
      if (!saving) {
        return false;
      }
      
      // Execute in a transaction to ensure both deletes work together
      await db.transaction(async (tx) => {
        // Delete any related transactions with this saving ID as sourceId
        await tx
          .delete(transactions)
          .where(
            and(
              eq(transactions.type, 'saving'),
              eq(transactions.sourceId, id)
            )
          );
          
        // Delete the saving entry
        await tx
          .delete(savings)
          .where(eq(savings.id, id));
      });
      
      return true;
    } catch (error) {
      console.error("Error deleting saving:", error);
      return false;
    }
  }

  async getMonthlySavings(userId: number, month: string, year: number): Promise<Saving | undefined> {
    const [saving] = await db
      .select()
      .from(savings)
      .where(
        and(
          eq(savings.userId, userId),
          eq(savings.month, month),
          eq(savings.year, year)
        )
      );
    return saving;
  }

  async getYearlySavings(userId: number, year: number): Promise<Saving[]> {
    return db
      .select()
      .from(savings)
      .where(
        and(
          eq(savings.userId, userId),
          eq(savings.year, year)
        )
      );
  }

  // Vault Goals operations

    async getMonthlyVaultTransactions(
    userId: number,
    month: number,
    year: number
  ): Promise<VaultTransaction[]> {
    const IST_OFFSET = 330 * 60 * 1000;

    const startDate = new Date(
      Date.UTC(year, month - 1, 1) - IST_OFFSET
    );

    const endDate = new Date(
      Date.UTC(year, month, 1) - IST_OFFSET
    );

    return db
      .select()
      .from(vaultTransactions)
      .where(
        and(
          eq(vaultTransactions.userId, userId),
          gte(vaultTransactions.date, startDate),
          lt(vaultTransactions.date, endDate)
        )
      )
      .orderBy(
        desc(vaultTransactions.date),
        desc(vaultTransactions.id)
      );
  }

  async getAvailableMonthlySavings(
    userId: number,
    month: number,
    year: number,
    executor: Pick<typeof db, "select"> = db
  ): Promise<number> {
    const IST_OFFSET = 330 * 60 * 1000;

    const startDate = new Date(
      Date.UTC(year, month - 1, 1) - IST_OFFSET
    );

    const endDate = new Date(
      Date.UTC(year, month, 1) - IST_OFFSET
    );

    const monthlyIncomes = await executor
      .select()
      .from(incomes)
      .where(
        and(
          eq(incomes.userId, userId),
          gte(incomes.date, startDate),
          lt(incomes.date, endDate)
        )
      );

    const monthlyExpenses = await executor
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.userId, userId),
          gte(expenses.date, startDate),
          lt(expenses.date, endDate)
        )
      );

    const monthlyBills = await executor
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.type, "bill"),
          gte(transactions.date, startDate),
          lt(transactions.date, endDate)
        )
      );

    const vaultHistory = await executor
      .select()
      .from(vaultTransactions)
      .where(
        and(
          eq(vaultTransactions.userId, userId),
          gte(vaultTransactions.date, startDate),
          lt(vaultTransactions.date, endDate)
        )
      );

    const totalIncome = monthlyIncomes.reduce(
      (sum, income) => sum + income.amount, 0
    );

    const regularExpenses = monthlyExpenses.reduce(
      (sum, expense) => sum + expense.amount, 0
    );

    const billPayments = monthlyBills.reduce(
      (sum, bill) => sum + bill.amount, 0
    );

    const vaultAdditions = vaultHistory
      .filter(transaction => transaction.type === "addition")
      .reduce(
        (sum, transaction) => sum + transaction.amount, 0
      );

    const vaultReturns = vaultHistory
      .filter(transaction => transaction.type === "return")
      .reduce(
        (sum, transaction) => sum + transaction.amount, 0
      );

    return Math.max(
      0,
      totalIncome -
        regularExpenses -
        billPayments -
        vaultAdditions +
        vaultReturns
    );
  }
  
  async getVaultGoals(userId: number): Promise<VaultGoal[]> {
    return db.select().from(vaultGoals).where(eq(vaultGoals.userId, userId));
  }

  async getVaultGoalById(id: number): Promise<VaultGoal | undefined> {
    const [goal] = await db.select().from(vaultGoals).where(eq(vaultGoals.id, id));
    return goal;
  }

  async createVaultGoal(
    insertGoal: InsertVaultGoal
  ): Promise<VaultGoal> {
    const initialAmount = insertGoal.currentAmount ?? 0;

    if (
      typeof initialAmount !== "number" ||
      !Number.isFinite(initialAmount) ||
      initialAmount < 0
    ) {
      throw new Error("Invalid initial amount");
    }

    return db.transaction(async (tx) => {
      // Serialize Vault operations for this user
      const [user] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, insertGoal.userId))
        .for("update");

      if (!user) {
        throw new Error("User not found");
      }

      const now = new Date();

      // Validate initial funding against current IST month
      if (initialAmount > 0) {
        const istNow = new Date(
          now.getTime() + 330 * 60 * 1000
        );

        const month = istNow.getUTCMonth() + 1;
        const year = istNow.getUTCFullYear();

        const availableSavings =
          await this.getAvailableMonthlySavings(
            insertGoal.userId,
            month,
            year,
            tx
          );

        if (initialAmount > availableSavings) {
          throw new Error("Insufficient Monthly Savings");
        }
      }

      // Create the Vault goal
      const [goal] = await tx
        .insert(vaultGoals)
        .values({
          ...insertGoal,
          currentAmount: initialAmount
        })
        .returning();

      // Record initial funding as a Vault contribution
      if (initialAmount > 0) {
        await tx.insert(vaultTransactions).values({
          userId: goal.userId,
          goalId: goal.id,
          goalName: goal.name,
          type: "addition",
          amount: initialAmount,
          purpose: "Initial goal funding",
          date: now
        });
      }

      return goal;
    });
  }

  async updateVaultGoal(
    id: number,
    goalUpdate: Partial<InsertVaultGoal>
  ): Promise<VaultGoal | undefined> {
    // Allow only editable goal details
    const {
      name,
      targetAmount,
      deadline,
      notes
    } = goalUpdate;

    const [updatedGoal] = await db
      .update(vaultGoals)
      .set({
        name,
        targetAmount,
        deadline,
        notes
      })
      .where(eq(vaultGoals.id, id))
      .returning();

    return updatedGoal;
  }

  async deleteVaultGoal(
    id: number,
    action?: "return" | "expense"
  ): Promise<boolean> {
    const existingGoal = await this.getVaultGoalById(id);

    if (!existingGoal) return false;

    return db.transaction(async (tx) => {
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, existingGoal.userId))
        .for("update");

      const [goal] = await tx
        .select()
        .from(vaultGoals)
        .where(eq(vaultGoals.id, id))
        .for("update");

      if (!goal) return false;

      const remainingAmount = goal.currentAmount || 0;

      if (remainingAmount > 0) {
        if (action !== "return" && action !== "expense") {
          throw new Error(
            "Choose how to handle the remaining Vault funds"
          );
        }

        // Preserve the financial history before deleting
        await tx.insert(vaultTransactions).values({
          userId: goal.userId,
          goalId: goal.id,
          goalName: goal.name,
          type: action === "return"
            ? "return"
            : "deletion_expense",
          amount: remainingAmount,
          purpose: action === "return"
            ? "Returned to Monthly Savings"
            : "Remaining funds recorded as an expense",
          date: new Date()
        });
      }

      const [deletedGoal] = await tx
        .delete(vaultGoals)
        .where(eq(vaultGoals.id, id))
        .returning();

      return !!deletedGoal;
    });
  }
  
  async addFundsToGoal(
    id: number,
    amount: number
  ): Promise<VaultGoal | undefined> {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Invalid amount");
    }

    const existingGoal = await this.getVaultGoalById(id);

    if (!existingGoal) return undefined;

    return db.transaction(async (tx) => {
      // Lock the user to serialize Vault balance operations
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, existingGoal.userId))
        .for("update");

      // Lock the selected Vault goal
      const [goal] = await tx
        .select()
        .from(vaultGoals)
        .where(eq(vaultGoals.id, id))
        .for("update");

      if (!goal) return undefined;

      // Determine the current month and year in IST
      const now = new Date();
      const istNow = new Date(
        now.getTime() + 330 * 60 * 1000
      );

      const month = istNow.getUTCMonth() + 1;
      const year = istNow.getUTCFullYear();

      const availableSavings =
        await this.getAvailableMonthlySavings(
          goal.userId,
          month,
          year,
          tx
        );

      if (amount > availableSavings) {
        throw new Error("Insufficient Monthly Savings");
      }

      // Update Vault balance
      const [updatedGoal] = await tx
        .update(vaultGoals)
        .set({
          currentAmount: (goal.currentAmount || 0) + amount
        })
        .where(eq(vaultGoals.id, id))
        .returning();

      // Record the contribution
      await tx.insert(vaultTransactions).values({
        userId: goal.userId,
        goalId: goal.id,
        goalName: goal.name,
        type: "addition",
        amount,
        purpose: null,
        date: now
      });

      return updatedGoal;
    });
  }

  async withdrawFundsFromGoal(
    id: number,
    amount: number,
    purpose?: string,
    destination: "expense" | "return" = "expense"
  ): Promise<VaultGoal | undefined> {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Invalid amount");
    }

    if (destination !== "expense" && destination !== "return") {
      throw new Error("Invalid withdrawal destination");
    }

    const existingGoal = await this.getVaultGoalById(id);

    if (!existingGoal) return undefined;

    return db.transaction(async (tx) => {
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, existingGoal.userId))
        .for("update");

      const [goal] = await tx
        .select()
        .from(vaultGoals)
        .where(eq(vaultGoals.id, id))
        .for("update");

      if (!goal) return undefined;

      const currentAmount = goal.currentAmount || 0;

      if (amount > currentAmount) {
        throw new Error("Insufficient Vault funds");
      }

      // Reduce the Vault balance
      const [updatedGoal] = await tx
        .update(vaultGoals)
        .set({
          currentAmount: currentAmount - amount
        })
        .where(eq(vaultGoals.id, id))
        .returning();

      // Record the withdrawal according to its destination
      await tx.insert(vaultTransactions).values({
        userId: goal.userId,
        goalId: goal.id,
        goalName: goal.name,
        type: destination === "return"
          ? "return"
          : "withdrawal",
        amount,
        purpose: purpose?.trim() || null,
        date: new Date()
      });

      return updatedGoal;
    });
  }

  // Debts operations
  async getDebts(userId: number): Promise<Debt[]> {
    return db.select().from(debts).where(eq(debts.userId, userId));
  }

  async getDebtById(id: number): Promise<Debt | undefined> {
    const [debt] = await db.select().from(debts).where(eq(debts.id, id));
    return debt;
  }

  async createDebt(insertDebt: InsertDebt): Promise<Debt> {
    const [debt] = await db.insert(debts).values(insertDebt).returning();
    
    // Create a transaction record for this debt
    await this.createTransaction({
      userId: debt.userId,
      type: "debt",
      amount: debt.totalAmount,
      description: debt.name,
      date: new Date(),
      category: debt.category || null,
      sourceId: debt.id,
      destinationId: null
    });
    
    return debt;
  }

  async updateDebt(id: number, debtUpdate: Partial<InsertDebt>): Promise<Debt | undefined> {
    return db.transaction(async (tx) => {
      const [updatedDebt] = await tx
        .update(debts)
        .set(debtUpdate)
        .where(eq(debts.id, id))
        .returning();
  
      if (!updatedDebt) return undefined;
  
      // Synchronize the related transaction
      await tx
        .update(transactions)
        .set({
          amount: updatedDebt.totalAmount,
          description: updatedDebt.name,
          category: updatedDebt.category
        })
        .where(
          and(
            eq(transactions.userId, updatedDebt.userId),
            eq(transactions.type, "debt"),
            eq(transactions.sourceId, id)
          )
        );
  
      return updatedDebt;
    });
  }

  async deleteDebt(id: number): Promise<boolean> {
    try {
      // Get the debt to verify it exists and get its information
      const [debt] = await db
        .select()
        .from(debts)
        .where(eq(debts.id, id));
        
      if (!debt) {
        return false;
      }
      
      // Execute in a transaction to ensure both deletes work together
      await db.transaction(async (tx) => {
        // Delete any related transactions with this debt ID as sourceId
        await tx
          .delete(transactions)
          .where(
            and(
              eq(transactions.type, 'debt'),
              eq(transactions.sourceId, id)
            )
          );
          
        // Delete the debt entry
        await tx
          .delete(debts)
          .where(eq(debts.id, id));
      });
      
      return true;
    } catch (error) {
      console.error("Error deleting debt:", error);
      return false;
    }
  }

  async getDebtsByOwnership(userId: number, isOwedByUser: boolean): Promise<Debt[]> {
    return db
      .select()
      .from(debts)
      .where(
        and(
          eq(debts.userId, userId),
          eq(debts.isOwedByUser, isOwedByUser)
        )
      );
  }

  async getTotalDebts(userId: number, isOwedByUser: boolean): Promise<number> {
    const debts = await this.getDebtsByOwnership(userId, isOwedByUser);
    return debts.reduce((total, debt) => total + debt.remainingAmount, 0);
  }

  async getOwedByUserDebts(userId: number): Promise<Debt[]> {
    return this.getDebtsByOwnership(userId, true);
  }

  async getOwedToUserDebts(userId: number): Promise<Debt[]> {
    return this.getDebtsByOwnership(userId, false);
  }

  // Bills operations
  async getBills(userId: number): Promise<Bill[]> {
    return db.select().from(bills).where(eq(bills.userId, userId));
  }

  async getBillById(id: number): Promise<Bill | undefined> {
    const [bill] = await db.select().from(bills).where(eq(bills.id, id));
    return bill;
  }

  async createBill(insertBill: InsertBill): Promise<Bill> {
    return db.transaction(async (tx) => {
      const [bill] = await tx
        .insert(bills)
        .values(insertBill)
        .returning();
  
      // Create a transaction only if the bill is paid
      if (bill.isPaid === true) {
        await tx.insert(transactions).values({
          userId: bill.userId,
          type: "bill",
          amount: bill.amount,
          description: bill.name,
          date: new Date(),
          category: bill.category,
          sourceId: bill.id,
          destinationId: null
        });
      }
  
      return bill;
    });
  }

  async updateBill(id: number, billUpdate: Partial<InsertBill>): Promise<Bill | undefined> {
    return db.transaction(async (tx) => {
      const [existingBill] = await tx
        .select()
        .from(bills)
        .where(eq(bills.id, id))
        .for("update");
  
      if (!existingBill) return undefined;
  
      const [updatedBill] = await tx
        .update(bills)
        .set(billUpdate)
        .where(eq(bills.id, id))
        .returning();
  
      if (!updatedBill) return undefined;
  
      const transactionFilter = and(
        eq(transactions.userId, updatedBill.userId),
        eq(transactions.type, "bill"),
        eq(transactions.sourceId, id)
      );
  
      if (updatedBill.isPaid === true) {
        const [existingTransaction] = await tx
          .select()
          .from(transactions)
          .where(transactionFilter);
  
        if (existingTransaction) {
          await tx
            .update(transactions)
            .set({
              amount: updatedBill.amount,
              description: updatedBill.name,
              category: updatedBill.category,
              date: existingBill.isPaid
                ? existingTransaction.date
                : new Date()
            })
            .where(transactionFilter);
        } else {
          await tx.insert(transactions).values({
            userId: updatedBill.userId,
            type: "bill",
            amount: updatedBill.amount,
            description: updatedBill.name,
            date: new Date(),
            category: updatedBill.category,
            sourceId: id,
            destinationId: null
          });
        }
      } else {
        await tx
          .delete(transactions)
          .where(transactionFilter);
      }
  
      return updatedBill;
    });
  }

  async deleteBill(id: number): Promise<boolean> {
    try {
      // Get the bill to verify it exists and get its information
      const [bill] = await db
        .select()
        .from(bills)
        .where(eq(bills.id, id));
        
      if (!bill) {
        return false;
      }
      
      // Execute in a transaction to ensure both deletes work together
      await db.transaction(async (tx) => {
        // Delete any related transactions with this bill ID as sourceId
        await tx
          .delete(transactions)
          .where(
            and(
              eq(transactions.type, 'bill'),
              eq(transactions.sourceId, id)
            )
          );
          
        // Delete the bill entry
        await tx
          .delete(bills)
          .where(eq(bills.id, id));
      });
      
      return true;
    } catch (error) {
      console.error("Error deleting bill:", error);
      return false;
    }
  }

  async getUpcomingBills(userId: number, daysAhead: number): Promise<Bill[]> {
    const now = new Date();
    const future = new Date();
    future.setDate(now.getDate() + daysAhead);
    
    return db
      .select()
      .from(bills)
      .where(
        and(
          eq(bills.userId, userId),
          eq(bills.isPaid, false),
          gte(bills.dueDate, now),
          lte(bills.dueDate, future)
        )
      )
      .orderBy(bills.dueDate);
  }

  async markBillAsPaid(id: number): Promise<Bill | undefined> {
    return this.updateBill(id, { isPaid: true });
  }

  async getUnpaidBills(userId: number): Promise<Bill[]> {
    return db
      .select()
      .from(bills)
      .where(
        and(
          eq(bills.userId, userId),
          eq(bills.isPaid, false)
        )
      )
      .orderBy(bills.dueDate);
  }
  
  async getBillsForMonth(
    userId: number,
    month: number,
    year: number
  ): Promise<Bill[]> {
    const IST_OFFSET = 330 * 60 * 1000;

    const startDate = new Date(
      Date.UTC(year, month - 1, 1) - IST_OFFSET
    );

    const endDate = new Date(
      Date.UTC(year, month, 1) - IST_OFFSET
    );

    return db
      .select()
      .from(bills)
      .where(
        and(
          eq(bills.userId, userId),
          gte(bills.dueDate, startDate),
          lt(bills.dueDate, endDate)
        )
      )
      .orderBy(asc(bills.dueDate));
  }

  // Transactions operations
  async getTransactions(userId: number): Promise<Transaction[]> {
    return db.select().from(transactions).where(eq(transactions.userId, userId));
  }

  async getTransactionById(id: number): Promise<Transaction | undefined> {
    const [transaction] = await db.select().from(transactions).where(eq(transactions.id, id));
    return transaction;
  }

  async createTransaction(insertTransaction: InsertTransaction): Promise<Transaction> {
    const [transaction] = await db.insert(transactions).values(insertTransaction).returning();
    return transaction;
  }

  async getRecentTransactions(userId: number, limit: number): Promise<Transaction[]> {
    return db
      .select()
      .from(transactions)
      .where(eq(transactions.userId, userId))
      .orderBy(desc(transactions.date))
      .limit(limit);
  }

  async getMonthlyTransactions(userId: number, month: number, year: number): Promise<Transaction[]> {
    const IST_OFFSET = 330 * 60 * 1000;
    
    const startDate = new Date(
      Date.UTC(year, month - 1, 1) - IST_OFFSET
    );
    
    const endDate = new Date(
      Date.UTC(year, month, 1) - IST_OFFSET
    );
  
    return db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          gte(transactions.date, startDate),
          lt(transactions.date, endDate)
        )
      )
      .orderBy(desc(transactions.date), desc(transactions.id));
  }

  // Enhanced clearAllData method for thorough data cleaning
  async clearAllData(userId: number): Promise<boolean> {
    try {
      console.log(`Starting clearAllData for user ${userId}`);
      
      // First verify what data exists for this user
      const incomeCount = await db
        .select({ count: count() })
        .from(incomes)
        .where(eq(incomes.userId, userId));
      
      const expenseCount = await db
        .select({ count: count() })
        .from(expenses)
        .where(eq(expenses.userId, userId));
      
      const savingsCount = await db
        .select({ count: count() })
        .from(savings)
        .where(eq(savings.userId, userId));
      
      const goalsCount = await db
        .select({ count: count() })
        .from(vaultGoals)
        .where(eq(vaultGoals.userId, userId));
      
      const debtsCount = await db
        .select({ count: count() })
        .from(debts)
        .where(eq(debts.userId, userId));
      
      const billsCount = await db
        .select({ count: count() })
        .from(bills)
        .where(eq(bills.userId, userId));
      
      const transactionsCount = await db
        .select({ count: count() })
        .from(transactions)
        .where(eq(transactions.userId, userId));
      
      console.log(`Before deletion - Counts for user ${userId}:
        Incomes: ${incomeCount[0]?.count || 0}
        Expenses: ${expenseCount[0]?.count || 0}
        Savings: ${savingsCount[0]?.count || 0}
        Goals: ${goalsCount[0]?.count || 0}
        Debts: ${debtsCount[0]?.count || 0}
        Bills: ${billsCount[0]?.count || 0}
        Transactions: ${transactionsCount[0]?.count || 0}
      `);
      
      // Delete all user data in a transaction
      // Starting with transactions first to avoid foreign key issues
      await db.transaction(async (tx) => {
        // Serialize account reset with Vault balance operations
        const [user] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, userId))
          .for("update");

        if (!user) {
          throw new Error("User not found");
        }

        // Delete in specific order to prevent constraint issues
        console.log(`Deleting Vault transactions for user ${userId}`);
        await tx
          .delete(vaultTransactions)
          .where(eq(vaultTransactions.userId, userId));

        console.log(`Deleting transactions for user ${userId}`);
        await tx
          .delete(transactions)
          .where(eq(transactions.userId, userId));
        
        console.log(`Deleting incomes for user ${userId}`);
        await tx.delete(incomes).where(eq(incomes.userId, userId));
        
        console.log(`Deleting expenses for user ${userId}`);
        await tx.delete(expenses).where(eq(expenses.userId, userId));
        
        console.log(`Deleting savings for user ${userId}`);
        await tx.delete(savings).where(eq(savings.userId, userId));
        
        console.log(`Deleting vault goals for user ${userId}`);
        await tx.delete(vaultGoals).where(eq(vaultGoals.userId, userId));
        
        console.log(`Deleting debts for user ${userId}`);
        await tx.delete(debts).where(eq(debts.userId, userId));
        
        console.log(`Deleting bills for user ${userId}`);
        await tx.delete(bills).where(eq(bills.userId, userId));
      });
      
      // Verify deletion was successful
      const afterIncomeCount = await db
        .select({ count: count() })
        .from(incomes)
        .where(eq(incomes.userId, userId));
      
      const afterTransactionsCount = await db
        .select({ count: count() })
        .from(transactions)
        .where(eq(transactions.userId, userId));
      
      const afterGoalsCount = await db
        .select({ count: count() })
        .from(vaultGoals)
        .where(eq(vaultGoals.userId, userId));
      
      console.log(`After deletion - Counts for user ${userId}:
        Incomes: ${afterIncomeCount[0]?.count || 0}
        Transactions: ${afterTransactionsCount[0]?.count || 0}
        Goals: ${afterGoalsCount[0]?.count || 0}
      `);
      
      return true;
    } catch (error) {
      console.error("Error clearing user data:", error);
      return false;
    }
  }
}

// Use Database storage instead of memory storage
export const storage = new DatabaseStorage();
