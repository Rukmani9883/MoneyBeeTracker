import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Transaction } from "@shared/schema";
import { getCategoryIcon } from "./CategoryIcons";
import { useEffect, useMemo } from "react";
import {
  PiggyBank,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt
} from "lucide-react";

type VaultTransactionType =
  | "addition"
  | "withdrawal"
  | "return"
  | "deletion_expense";

type DisplayTransaction = Omit<Transaction, "type" | "date"> & {
  type: string;
  date: Date | string;
  isVaultTransaction?: boolean;
  vaultTransactionType?: VaultTransactionType | null;
  goalId?: number | null;
  goalName?: string;
  purpose?: string | null;
};

interface RecentTransactionsProps {
  userId: number;
  limit?: number;
  month?: number;
  year?: number;
  autoRefresh?: boolean;
}

const RecentTransactions = ({ 
  userId, 
  limit = 4, 
  month, 
  year,
  autoRefresh = true 
}: RecentTransactionsProps) => {
  const queryClient = useQueryClient();
  
  // Get current financial period in Indian Standard Time
  const currentDate = new Date(
    Date.now() + 330 * 60 * 1000
  );

  const selectedMonth =
    month !== undefined
      ? month
      : currentDate.getUTCMonth();

  const selectedYear =
    year !== undefined
      ? year
      : currentDate.getUTCFullYear();
  
  // For API call we need to add 1 to month because JS months are 0-based
  const apiMonth = selectedMonth + 1;
  
  // Stable query key for the selected financial period
  const transactionsQueryKey = useMemo(
    () => [
      '/api/transactions/monthly',
      {
        userId,
        month: apiMonth,
        year: selectedYear,
        limit
      }
    ],
    [userId, apiMonth, selectedYear, limit]
  );
  
  // Refresh transactions whenever financial data changes
  useEffect(() => {
    const handleFinancialDataChanged = () => {
      queryClient.invalidateQueries({
        queryKey: transactionsQueryKey,
        exact: true,
        refetchType: 'active'
      });
    };

    window.addEventListener(
      'financial-data-changed',
      handleFinancialDataChanged
    );

    return () => {
      window.removeEventListener(
        'financial-data-changed',
        handleFinancialDataChanged
      );
    };
  }, [queryClient, transactionsQueryKey]);
  
  const {
    data: transactions,
    isLoading,
    isError,
    isFetching,
    refetch
  } = useQuery<DisplayTransaction[]>({
    queryKey: transactionsQueryKey,
    queryFn: async () => {
      const res = await fetch(
        `/api/transactions/monthly?userId=${userId}&month=${apiMonth}&year=${selectedYear}&limit=${limit}`,
        {
          credentials: 'include'
        }
      );

      if (!res.ok) {
        throw new Error('Failed to fetch transactions');
      }

      return res.json();
    },
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchInterval: autoRefresh ? 30000 : false
  });

  // Determine transaction labels, amount signs and colours
  const getTransactionPresentation = (
    transaction: DisplayTransaction
  ) => {
    if (transaction.isVaultTransaction) {
      switch (transaction.vaultTransactionType) {
        case "addition":
          return {
            label: "Transferred to Vault",
            prefix: "",
            color: "text-[#FFD700]"
          };

        case "withdrawal":
          return {
            label: "Vault withdrawal",
            prefix: "-",
            color: "text-[#F44336]"
          };

        case "return":
          return {
            label: "Returned to savings",
            prefix: "",
            color: "text-[#60A5FA]"
          };

        case "deletion_expense":
          return {
            label: "Goal deletion expense",
            prefix: "-",
            color: "text-[#F44336]"
          };
      }
    }

    const category =
      transaction.category?.toLowerCase() || "";

    if (transaction.type === "income") {
      return {
        label: "Income",
        prefix: "+",
        color: "text-[#4CAF50]"
      };
    }

    if (
      transaction.type === "bill" ||
      (
        transaction.type === "expense" &&
        category === "bill"
      )
    ) {
      return {
        label: "Bill Payment",
        prefix: "-",
        color: "text-[#F44336]"
      };
    }

    if (transaction.type === "expense") {
      return {
        label: category === "debt payment"
          ? "Debt Payment"
          : "Expense",
        prefix: "-",
        color: "text-[#F44336]"
      };
    }

    return {
      label: transaction.type === "transfer"
        ? "Transfer"
        : "Transaction",
      prefix: "",
      color: "text-[#CCCCCC]"
    };
  };

  // Display dedicated icons for Vault transactions
  const getTransactionIcon = (
    transaction: DisplayTransaction,
    color: string
  ) => {
    if (transaction.isVaultTransaction) {
      switch (transaction.vaultTransactionType) {
        case "addition":
          return (
            <PiggyBank className={`h-5 w-5 ${color}`} />
          );

        case "withdrawal":
          return (
            <ArrowUpRight className={`h-5 w-5 ${color}`} />
          );

        case "return":
          return (
            <ArrowDownLeft className={`h-5 w-5 ${color}`} />
          );

        case "deletion_expense":
          return (
            <Receipt className={`h-5 w-5 ${color}`} />
          );
      }
    }

    return getCategoryIcon(
      transaction.category,
      color
    );
  };
  
  // Display skeleton loading state
  if (isLoading) {
    return (
      <div className="bg-[#1E1E1E] rounded-xl p-5 shadow-lg animate-pulse">
        <div className="h-6 bg-[#2D2D2D] rounded w-1/3 mb-6"></div>
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="flex items-center justify-between py-3 border-b border-[#2D2D2D]">
            <div className="flex items-center">
              <div className="w-10 h-10 rounded-full bg-[#2D2D2D] mr-3"></div>
              <div>
                <div className="h-4 bg-[#2D2D2D] rounded w-24 mb-2"></div>
                <div className="h-3 bg-[#2D2D2D] rounded w-16"></div>
              </div>
            </div>
            <div className="text-right">
              <div className="h-4 bg-[#2D2D2D] rounded w-16 mb-2"></div>
              <div className="h-3 bg-[#2D2D2D] rounded w-12"></div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Display an explicit error state if transactions cannot be loaded
  if (isError) {
    return (
      <div className="bg-[#1E1E1E] rounded-xl p-5 shadow-lg">
        <h3 className="font-semibold text-white mb-6">
          Recent Transactions
        </h3>

        <div className="text-center py-8">
          <p className="text-[#F44336] font-medium">
            Unable to load transactions
          </p>

          <p className="text-sm text-[#999999] mt-2">
            Please try again to refresh your transaction history.
          </p>

          <button
            type="button"
            disabled={isFetching}
            onClick={() => refetch()}
            className="mt-4 px-4 py-2 rounded-md border border-[#FFD700] text-[#FFD700] hover:bg-[#2D2D2D] text-sm disabled:opacity-50"
          >
            {isFetching ? "Refreshing..." : "Try Again"}
          </button>
        </div>
      </div>
    );
  }

  // Sort transactions for display
  const processTransactions = (): DisplayTransaction[] => {
    if (!transactions || transactions.length === 0) return [];
  
    return [...transactions]
      .sort((a, b) => {
        const dateDifference =
          new Date(b.date).getTime() -
          new Date(a.date).getTime();
  
        return dateDifference || b.id - a.id;
      })
      .slice(0, limit);
  };
  
  // Get the sorted transactions list
  const displayTransactions = processTransactions();

  return (
    <div className="bg-[#1E1E1E] rounded-xl p-5 shadow-lg">
      <div className="flex justify-between items-center mb-6">
        <h3 className="font-semibold text-white">Recent Transactions</h3>
        {transactions && transactions.length > limit && (
          <button className="text-[#CCCCCC] hover:text-[#FFD700] text-sm transition-colors">
            View All
          </button>
        )}
      </div>
      
      {displayTransactions.length > 0 ? (
        displayTransactions.map((transaction, index) => {
          const isLastItem =
            index === displayTransactions.length - 1;

          const presentation =
            getTransactionPresentation(transaction);

          const amountPrefix = presentation.prefix;
          const amountColor = presentation.color;
          
          const formattedAmount = new Intl.NumberFormat('en-IN', { 
            style: 'currency', 
            currency: 'INR' 
          }).format(transaction.amount);
          
          const formattedDate = new Date(
            transaction.date
          ).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "Asia/Kolkata"
          });
          const transactionLabel = presentation.label;
          const color = presentation.color;
          
          return (
            <div 
              key={`${transaction.id}-${transaction.type}-${index}`} 
              className={`flex items-center justify-between py-3 hover:bg-[#252525] motion-safe:transition-colors motion-safe:duration-200 motion-safe:ease-out ${isLastItem ? '' : 'border-b border-[#2D2D2D]'}`}
            >
              <div className="flex items-center min-w-0 flex-1 mr-3">
                <div className="mr-3 shrink-0">
                  {transaction.isVaultTransaction ? (
                    <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center">
                      {getTransactionIcon(transaction, color)}
                    </div>
                  ) : (
                    getTransactionIcon(transaction, color)
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-white text-sm font-medium break-words">
                    {transaction.description}
                  </p>

                  <p className="text-[#999999] text-xs">
                    {formattedDate} · {transaction.category}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <p className={`font-mono font-medium ${amountColor}`}>
                  {amountPrefix}{formattedAmount}
                </p>

                <p className="text-xs text-[#999999]">
                  {transactionLabel}
                </p>
              </div>
            </div>
          );
        })
      ) : (
        <div className="text-center py-8 text-[#CCCCCC]">
          <p>No recent transactions</p>
          <p className="text-sm text-[#999999] mt-1">Add transactions to see them here</p>
        </div>
      )}
    </div>
  );
};

export default RecentTransactions;
