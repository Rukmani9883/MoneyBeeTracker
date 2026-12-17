import { Filter } from "lucide-react";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import SummaryCard from "@/components/SummaryCard";
import RecentTransactions from "@/components/RecentTransactions";
import UpcomingBills from "@/components/UpcomingBills";
import DateSelector from "@/components/DateSelector";
import { ResetDataButton } from "@/components/ResetDataButton";
import { 
  SalaryIcon, 
  ShoppingIcon, 
  InvestmentIcon, 
  UtilitiesIcon,
  DebtIcon
} from "@/components/CategoryIcons";
import ExpenseChart from "@/components/ExpenseChart";
import Vault from "@/components/Vault";

interface DashboardProps {
  userId: number;
}

interface DashboardSummary {
  totalIncome: number;
  totalExpenses: number;
  savings: number;
  billPayments: number;
  totalVault: number;
  totalUpcomingBills: number;
  totalBills: number;
  totalDebt: number;
  upcomingBills: any[];
  recentTransactions: any[];
  vaultGoals?: any[];
}

const Dashboard = ({ userId }: DashboardProps) => {
  const queryClient = useQueryClient();

  // Current month and year in Indian Standard Time
  const istNow = new Date(
    Date.now() + 330 * 60 * 1000
  );

  const currentMonth = istNow.getUTCMonth();
  const currentYear = istNow.getUTCFullYear();

  const [selectedMonth, setSelectedMonth] =
    useState<number>(currentMonth);

  const [selectedYear, setSelectedYear] =
    useState<number>(currentYear);

  const isCurrentPeriod =
    selectedMonth === currentMonth &&
    selectedYear === currentYear;
  
  // Handle date change from DateSelector
  const handleDateChange = (month: number, year: number) => {
    setSelectedMonth(month);
    setSelectedYear(year);
    
    // When date changes, invalidate all queries that depend on it
    // For API, we need month to be 1-based
    const apiMonth = month + 1;
    
    // Invalidate transaction queries to force a refresh
    queryClient.invalidateQueries({ 
      queryKey: ['/api/transactions/monthly', { userId, month: apiMonth, year }]
    });
    
    // Invalidate upcoming bills
    queryClient.invalidateQueries({
      queryKey: ['/api/bills/upcoming', { userId, month: apiMonth, year }]
    });
  };
  
  const {
    data: summary,
    isLoading: isSummaryLoading,
    isError: isSummaryError
  } = useQuery<DashboardSummary>({
    queryKey: ['/api/dashboard/summary', userId, selectedMonth, selectedYear],
    queryFn: async () => {
      // For JavaScript, months are 0-based (0 = January, 11 = December)
      // But the API expects 1-based months, so we add 1 to selectedMonth
      const jsMonth = selectedMonth + 1;
      const res = await fetch(`/api/dashboard/summary?userId=${userId}&month=${jsMonth}&year=${selectedYear}`);
      if (!res.ok) throw new Error('Failed to fetch dashboard summary');
      return res.json();
    }
  });

    // Fetch current-month financial data for Vault funding
  // when the Dashboard is displaying a different month.
  const {
    data: currentMonthSummary,
    isLoading: isCurrentMonthSummaryLoading,
    isError: isCurrentMonthSummaryError
  } = useQuery<DashboardSummary>({
    queryKey: [
      "/api/dashboard/summary",
      userId,
      currentMonth,
      currentYear
    ],
    queryFn: async () => {
      const apiMonth = currentMonth + 1;

      const res = await fetch(
        `/api/dashboard/summary?userId=${userId}&month=${apiMonth}&year=${currentYear}`,
        {
          credentials: "include"
        }
      );

      if (!res.ok) {
        throw new Error(
          "Failed to fetch current month savings"
        );
      }

      return res.json();
    },
    enabled: !isCurrentPeriod
  });

  const availableVaultSavings = isCurrentPeriod
    ? summary?.savings
    : currentMonthSummary?.savings;

  const isVaultSavingsLoading = isCurrentPeriod
    ? isSummaryLoading
    : isCurrentMonthSummaryLoading;

  const isVaultSavingsError = isCurrentPeriod
    ? isSummaryError
    : isCurrentMonthSummaryError;

  // Effect to refresh data when a financial transaction is added/updated/deleted
  useEffect(() => {
    // Create event listener for custom events signaling financial data changes
    const handleFinancialDataChange = () => {
      // Invalidate all relevant queries to ensure fresh data
      const apiMonth = selectedMonth + 1;
      
      // Refresh all Dashboard summary periods,
      // including the current month's Vault funding balance.
      queryClient.invalidateQueries({
        queryKey: ['/api/dashboard/summary']
      });
      
      // Invalidate transactions
      queryClient.invalidateQueries({ 
        queryKey: ['/api/transactions/monthly', { userId, month: apiMonth, year: selectedYear }]
      });
      
      // Invalidate upcoming bills
      queryClient.invalidateQueries({
        queryKey: ['/api/bills/upcoming', { userId, month: apiMonth, year: selectedYear }]
      });
    };
    
    // Add listener for the custom event
    window.addEventListener('financial-data-changed', handleFinancialDataChange);
    
    // Cleanup
    return () => {
      window.removeEventListener('financial-data-changed', handleFinancialDataChange);
    };
  }, [queryClient, userId, selectedMonth, selectedYear]);

  return (
    <>
      <Header title="Dashboard" userId={userId} />
      
      <div className="p-4 md:p-6 fade-in">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 mb-6 p-3 rounded-lg border border-[#333333] bg-[#1E1E1E] md:flex md:gap-4 md:p-0 md:border-0 md:bg-transparent md:rounded-none">
        
          {/* Filter heading */}
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 md:h-5 md:w-5 text-[#FFD700] shrink-0" />
        
            <h2 className="text-sm md:text-lg font-medium text-white whitespace-nowrap">
              Filter by Period
            </h2>
          </div>
        
          {/* Month and year dropdowns */}
          <div className="col-span-2 row-start-2 md:order-2">
            <DateSelector onDateChange={handleDateChange} />
          </div>
        
          {/* Reset button */}
          <div className="col-start-2 row-start-1 justify-self-end md:order-3 md:ml-auto">
            <ResetDataButton />
          </div>
        </div>
        
        {/* Financial Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-3 gap-4 mb-6 staggered-cards">
          <SummaryCard
            title="Total Income"
            amount={summary?.totalIncome || 0}
            icon={<SalaryIcon color="text-[#FFD700]" />}
            iconColor=""
            linkTo="/income"
          />
          
          <SummaryCard
            title="Total Expenses"
            amount={summary?.totalExpenses || 0}
            icon={<ShoppingIcon color="text-[#F44336]" />}
            iconColor=""
            linkTo="/expenses"
          />
          
          <SummaryCard
            title="Monthly Savings"
            amount={summary?.savings || 0}
            subtitle={summary?.savings ? 
              `${Math.round((summary.savings / (summary.totalIncome || 1)) * 100)}% of income` :
              ""}
            icon={<InvestmentIcon color="text-[#4CAF50]" />}
            iconColor=""
            linkTo="/savings"
          />
          
          <SummaryCard
            title="Vault Goals"
            amount={summary?.totalVault || 0}
            icon={<InvestmentIcon color="text-[#FFD700]" />}
            iconColor=""
            linkTo="/vault"
          />
          
          <SummaryCard
            title="Upcoming Bills"
            amount={summary?.totalUpcomingBills || 0}
            icon={<UtilitiesIcon color="text-[#2196F3]" />}
            iconColor=""
            linkTo="/bills"
          />
          
          <SummaryCard
            title="Total Debt"
            amount={summary?.totalDebt || 0}
            icon={<DebtIcon color="text-[#F44336]" />}
            iconColor=""
            linkTo="/debt"
          />
          </div>


        {/* Expense Chart & Vault */}
        <div className="grid grid-cols-1 lg:grid-cols-10 gap-6 mb-6">
          <div className="lg:col-span-7">
            <ExpenseChart 
              userId={userId}
              month={selectedMonth}
              year={selectedYear}
            />
          </div>
          <div className="lg:col-span-3">
            <Vault
              userId={userId}
              monthlySavings={availableVaultSavings}
              savingsLoading={isVaultSavingsLoading}
              savingsError={isVaultSavingsError}
            />
          </div>
        </div>

        {/* Recent Transactions & Upcoming Bills */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <RecentTransactions 
            userId={userId} 
            month={selectedMonth} 
            year={selectedYear}
          />
          <UpcomingBills 
            userId={userId}
            month={selectedMonth} 
            year={selectedYear}
          />
        </div>
      </div>
    </>
  );
};

export default Dashboard;
