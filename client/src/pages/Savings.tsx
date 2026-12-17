import { useState } from "react";
import { useReducedMotion } from "framer-motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Saving } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { formatCurrency } from "@/lib/utils";
import ProgressBar from "@/components/ProgressBar";
import { useToast } from "@/hooks/use-toast";
import DateSelector from "@/components/DateSelector";
import { notifyFinancialDataChanged } from "@/lib/eventUtils";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Target, TrendingUp, ChevronRight, TrendingDown, AlertTriangle, BadgeCheck, Filter } from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

interface SavingsPageProps {
  userId: number;
}

const SavingsPage = ({ userId }: SavingsPageProps) => {
  const prefersReducedMotion = useReducedMotion();
  const [isSettingGoal, setIsSettingGoal] = useState(false);
  const [goalAmount, setGoalAmount] = useState("");
  // Current financial period in Indian Standard Time
  const istNow = new Date(
    Date.now() + 330 * 60 * 1000
  );

  const [selectedMonth, setSelectedMonth] =
    useState<number>(istNow.getUTCMonth());

  const [selectedYear, setSelectedYear] =
    useState<number>(istNow.getUTCFullYear());
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Handle selected financial period changes
  const handleDateChange = (month: number, year: number) => {
    setSelectedMonth(month);
    setSelectedYear(year);
  };

  // Get total income, expenses, and savings from summary
  const {
    data: summary,
    isLoading: isSummaryLoading,
    isError: isSummaryError,
    refetch: refetchSummary
  } = useQuery({
    queryKey: ['/api/dashboard/summary', userId, selectedMonth, selectedYear],
    queryFn: async () => {
      // API expects 1-based months
      const apiMonth = selectedMonth + 1;
      const res = await fetch(`/api/dashboard/summary?userId=${userId}&month=${apiMonth}&year=${selectedYear}`);
      if (!res.ok) throw new Error('Failed to fetch dashboard summary');
      return res.json();
    }
  });

  // Get savings history with date filter
  const {
    data: savings,
    isLoading: isSavingsLoading,
    isError: isSavingsError,
    refetch: refetchSavings
  } = useQuery<Saving[]>({
    queryKey: ['/api/savings', userId, selectedMonth, selectedYear],
    queryFn: async () => {
      // API expects 1-based months
      const apiMonth = selectedMonth + 1;
      const res = await fetch(`/api/savings?userId=${userId}&month=${apiMonth}&year=${selectedYear}`);
      if (!res.ok) throw new Error('Failed to fetch savings history');
      return res.json();
    }
  });

    const isFinancialDataLoading =
    isSummaryLoading || isSavingsLoading;

  const isFinancialDataError =
    isSummaryError ||
    isSavingsError ||
    (!isSummaryLoading &&
      (!summary ||
        typeof summary.savings !== "number" ||
        !Number.isFinite(summary.savings)));

  // Set savings goal mutation
  const setSavingsGoalMutation = useMutation({
    mutationFn: async (data: { userId: number, month: string, year: number, amount: number, goal: number }) => {
    const response = await apiRequest('POST', '/api/savings', data);
    return response as Saving;
    },
    onSuccess: async () => {
    
      setIsSettingGoal(false);
      setGoalAmount("");
    
      toast({
        title: "Savings goal set",
        description: "Your monthly savings goal has been updated.",
        variant: "default",
      });
    
      await queryClient.invalidateQueries({
        queryKey: ['/api/dashboard/summary']
      });
    
      await queryClient.invalidateQueries({
        queryKey: ['/api/savings']
      });

      notifyFinancialDataChanged();
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: `Failed to set savings goal: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  const handleSetGoal = () => {
    if (
      setSavingsGoalMutation.isPending ||
      isFinancialDataLoading ||
      isFinancialDataError
    ) return;

    const amount = Number(goalAmount);

    if (!Number.isFinite(amount) || amount <= 0) {
      toast({
        title: "Invalid amount",
        description:
          "Please enter a valid savings goal amount.",
        variant: "destructive",
      });
      return;
    }

    if (
      !summary ||
      typeof summary.savings !== "number" ||
      !Number.isFinite(summary.savings)
    ) {
      toast({
        title: "Savings data unavailable",
        description:
          "Please wait for your financial data to load and try again.",
        variant: "destructive",
      });
      return;
    }

    const monthNames = [
      "January", "February", "March", "April",
      "May", "June", "July", "August",
      "September", "October", "November", "December"
    ];

    setSavingsGoalMutation.mutate({
      userId,
      month: monthNames[selectedMonth],
      year: selectedYear,
      amount: summary.savings,
      goal: amount
    });
  };

  // Get selected month's savings
  const monthNames = [
    "January", "February", "March", "April",
    "May", "June", "July", "August",
    "September", "October", "November", "December"
  ];
  
  const currentSaving = savings?.find(
    s => s.month === monthNames[selectedMonth] &&
         s.year === selectedYear
  );
  
  const monthlyTarget = currentSaving?.goal ?? 0;
  const actualSavings = summary?.savings ?? 0;
  const remainingAmount = Math.max(0, monthlyTarget - actualSavings);
  
  // Calculate savings goal progress
  const savingsProgress = monthlyTarget > 0
    ? Math.min(100, Math.max(0, Math.round(
        (actualSavings / monthlyTarget) * 100
      )))
    : 0;
  
  // Donut chart data for selected month
  const chartData = monthlyTarget > 0
    ? [
        {
          name: "Saved",
          value: Math.min(actualSavings, monthlyTarget),
          color: "#4CAF50"
        },
        {
          name: "Remaining",
          value: remainingAmount,
          color: "#FFD700"
        }
      ].filter(item => item.value > 0)
    : [
        {
          name: "No goal set",
          value: 1,
          color: "#444444"
        }
      ];

  // Get saving status
  const getSavingStatus = () => {
    if (!summary) return { color: "#999999", icon: <AlertTriangle className="h-5 w-5" />, text: "No data" };
    
    if (summary.totalIncome === 0) {
      return {
        color: "#999999",
        icon: <AlertTriangle className="h-5 w-5" />,
        text: "No income recorded"
      };
    }
    
    const savingsRate = (summary.savings / summary.totalIncome) * 100;
    
    if (savingsRate >= 20) {
      return {
        color: "#4CAF50",
        icon: <BadgeCheck className="h-5 w-5" />,
        text: "Excellent saving"
      };
    } else if (savingsRate >= 10) {
      return {
        color: "#FFD700",
        icon: <TrendingUp className="h-5 w-5" />,
        text: "Good saving"
      };
    } else if (savingsRate > 0) {
      return {
        color: "#FF9800",
        icon: <ChevronRight className="h-5 w-5" />,
        text: "Saving, but could improve"
      };
    } else {
      return {
        color: "#FF9800",
        icon: <TrendingDown className="h-5 w-5" />,
        text: "No available monthly savings"
      };
    }
  };

  const savingStatus = getSavingStatus();

  return (
    <>
      <Header
        title="Savings Tracker"
        userId={userId}
        onAdd={() => {
          if (isFinancialDataLoading || isFinancialDataError) {
            toast({
              title: "Savings data unavailable",
              description: "Please load your financial data first.",
              variant: "destructive",
            });
            return;
          }

          setIsSettingGoal(true);
        }}
        addLabel="Set Monthly Goal"
      />
            
      <div className="p-4 md:p-6 fade-in">
        <div className="flex flex-col gap-3 mb-4 p-3 rounded-lg border border-[#333333] bg-[#1E1E1E] md:flex-row md:items-center md:gap-4 md:p-0 md:border-0 md:bg-transparent md:rounded-none">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 md:h-5 md:w-5 text-[#FFD700] shrink-0" />
        
            <h2 className="text-sm md:text-lg font-medium text-white whitespace-nowrap">
              Filter by Period
            </h2>
          </div>
        
          <DateSelector onDateChange={handleDateChange} />
        </div>
        
        {isFinancialDataLoading ? (
          <Card className="bg-[#1E1E1E] border-[#2D2D2D] mb-6">
            <CardContent
              className="p-6"
              role="status"
              aria-label="Loading savings data"
            >
              <div className="animate-pulse space-y-4">
                <div className="h-6 w-48 bg-[#2D2D2D] rounded" />

                <div className="h-64 bg-[#2D2D2D] rounded-lg" />

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="h-20 bg-[#2D2D2D] rounded-lg" />
                  <div className="h-20 bg-[#2D2D2D] rounded-lg" />
                  <div className="h-20 bg-[#2D2D2D] rounded-lg" />
                </div>
              </div>

              <p className="text-sm text-[#999999] mt-4">
                Loading your monthly savings...
              </p>
            </CardContent>
          </Card>
        ) : isFinancialDataError ? (
          <Card className="bg-[#1E1E1E] border-[#2D2D2D] mb-6">
            <CardContent className="p-8 text-center" role="alert">
              <AlertTriangle className="h-10 w-10 text-[#FF9800] mx-auto mb-3" />

              <h3 className="text-white font-medium mb-2">
                Unable to load savings data
              </h3>

              <p className="text-sm text-[#999999] mb-4">
                Your monthly savings balance is currently unavailable.
                Please try again.
              </p>

              <Button
                className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200]"
                onClick={() => {
                  void Promise.all([
                    refetchSummary(),
                    refetchSavings()
                  ]);
                }}
              >
                Try Again
              </Button>
            </CardContent>
          </Card>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          <Card className="bg-[#1E1E1E] border-[#2D2D2D] col-span-1 lg:col-span-2">
            <CardHeader className="p-3 md:p-6">
              <div className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-white text-lg md:text-xl font-semibold">
                  Savings Overview
                </CardTitle>
            
                <Button
                  className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200] shrink-0 h-8 md:h-10 px-2.5 md:px-4 text-xs md:text-sm"
                  onClick={() => setIsSettingGoal(true)}
                  aria-label="Set Monthly Goal"
                >
                  <Target className="h-4 w-4 mr-1 md:mr-2" />
                  <span className="md:hidden">Set Goal</span>
                  <span className="hidden md:inline">Set Monthly Goal</span>
                </Button>
              </div>
            
              <CardDescription className="text-[#CCCCCC] text-xs md:text-sm">
                Track your available monthly savings after regular expenses,
                bill payments and Vault contributions.
                Funds returned from Vault goals are included.
                Vault withdrawals are not deducted twice.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-80 relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartData}
                      cx="50%"
                      cy="45%"
                      innerRadius="58%"
                      outerRadius="82%"
                      dataKey="value"
                      nameKey="name"
                      startAngle={90}
                      endAngle={-270}
                      paddingAngle={chartData.length > 1 ? 3 : 0}
                      stroke="none"
                      cornerRadius={5}
                      isAnimationActive={!prefersReducedMotion}
                      animationBegin={0}
                    >
                      {chartData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.color}
                        />
                      ))}
                    </Pie>
              
                    {monthlyTarget > 0 && (
                      <Tooltip
                        formatter={(value) =>
                          formatCurrency(Number(value))
                        }
                        contentStyle={{
                          backgroundColor: "#2D2D2D",
                          border: "1px solid #444",
                          borderRadius: "8px",
                          color: "#F5F5F5"
                        }}
                        itemStyle={{ color: "#FFFFFF" }}
                      />
                    )}
              
                    <Legend
                      verticalAlign="bottom"
                      formatter={(value) => (
                        <span style={{ color: "#CCCCCC" }}>
                          {value}
                        </span>
                      )}
                    />
                  </PieChart>
                </ResponsiveContainer>
              
                <div
                  className="absolute left-1/2 flex flex-col items-center pointer-events-none"
                  style={{
                    top: "calc((100% - 30px) * 0.45)",
                    transform: "translate(-50%, -50%)"
                  }}
                >
                  <span className="text-[#CCCCCC] text-sm">
                    {monthlyTarget > 0
                      ? "Goal Completed"
                      : "No Goal Set"}
                  </span>
              
                  <span className="text-white text-3xl font-bold">
                    {savingsProgress}%
                  </span>
              
                  <span className="text-[#999999] text-xs mt-1">
                    {monthlyTarget > 0
                      ? `of ${formatCurrency(monthlyTarget)}`
                      : "Set a monthly target"}
                  </span>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card className="bg-[#2D2D2D] border-[#444]">
                  <CardContent className="p-4">
                    <div className="text-[#CCCCCC] text-sm mb-1">Income This Month</div>
                    <div className="text-white text-xl font-mono font-semibold">{formatCurrency(summary?.totalIncome || 0)}</div>
                  </CardContent>
                </Card>
                <Card className="bg-[#2D2D2D] border-[#444]">
                  <CardContent className="p-4">
                    <div className="text-[#CCCCCC] text-sm mb-1">Expenses This Month</div>
                    <div className="text-white text-xl font-mono font-semibold">{formatCurrency(summary?.totalExpenses || 0)}</div>
                  </CardContent>
                </Card>
                <Card className="bg-[#2D2D2D] border-[#444]">
                  <CardContent className="p-4">
                    <div className="text-[#CCCCCC] text-sm mb-1">Available Monthly Savings</div>
                    <div className="text-white text-xl font-mono font-semibold">
                      {isFinancialDataLoading
                        ? "Loading..."
                        : isFinancialDataError
                          ? "Unavailable"
                          : formatCurrency(actualSavings)}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-[#1E1E1E] border-[#2D2D2D]">
            <CardHeader>
              <CardTitle className="text-white text-xl font-semibold">Savings Goal</CardTitle>
              <CardDescription className="text-[#CCCCCC]">
                Your progress towards this month's goal
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <div className="text-white font-medium">Monthly Target</div>
                    <div className="text-[#FFD700] font-mono">
                      {formatCurrency(monthlyTarget)}
                    </div>
                  </div>
                  <div className="flex justify-between items-center mb-2">
                    <div className="text-white font-medium">Current Savings</div>
                    <div className="text-[#4CAF50] font-mono">
                      {formatCurrency(actualSavings)}
                    </div>
                  </div>
                  <div className="flex justify-between items-center mb-2">
                    <div className="text-white font-medium">Remaining</div>
                    <div className="text-[#CCCCCC] font-mono">
                      {formatCurrency(remainingAmount)}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-white text-sm">Progress</span>
                    <span className="text-xs font-mono text-[#CCCCCC]">{savingsProgress}%</span>
                  </div>
                  <ProgressBar 
                    percentage={savingsProgress}
                    color={
                      savingsProgress >= 100 ? "#4CAF50" :
                      savingsProgress >= 50 ? "#FFD700" : "#FF9800"
                    }
                  />
                  <div className="flex justify-between items-center mt-1">
                    <span className="text-xs text-[#999999]">{savingsProgress}% complete</span>
                    {savingsProgress >= 100 ? (
                      <span className="text-xs text-[#4CAF50]">Goal achieved!</span>
                    ) : (
                      <span className="text-xs text-[#FFD700]">Keep saving!</span>
                    )}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#2D2D2D]">
                  <div className="text-[#CCCCCC] text-sm mb-2">Savings Status</div>
                  <div className="flex items-center space-x-2">
                    <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center">
                      <span style={{ color: savingStatus.color }}>
                        {savingStatus.icon}
                      </span>
                    </div>
                    <div>
                      <div className="text-white font-medium">{savingStatus.text}</div>
                      <div className="text-[#999999] text-sm">
                        {summary && summary.totalIncome > 0 ? 
                          `${Math.round((summary.savings / summary.totalIncome) * 100)}% of income saved` : 
                          'Start tracking your income'
                        }
                      </div>
                    </div>
                  </div>
                </div>

                <Button 
                  className="w-full bg-[#2D2D2D] hover:bg-[#3D3D3D] text-white"
                  onClick={() => setIsSettingGoal(true)}
                >
                  <span className="flex items-center justify-center">
                    <span className="text-white">
                      <Target className="h-4 w-4 mr-2" />
                    </span>
                    <span>Update Savings Goal</span>
                  </span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
        )}

        <Card className="bg-[#1E1E1E] border-[#2D2D2D] mb-6">
          <CardHeader>
            <CardTitle className="text-white text-xl font-semibold">Savings Tips</CardTitle>
            <CardDescription className="text-[#CCCCCC]">
              Smart ways to increase your savings
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center">
                  <span className="text-[#FFD700]">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="12" y1="1" x2="12" y2="23"></line>
                      <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
                    </svg>
                  </span>
                </div>
                <h3 className="text-white font-medium">50/30/20 Rule</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Allocate 50% of income to needs, 30% to wants, and 20% to savings for a balanced financial plan.
                </p>
              </div>
              
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center">
                  <span className="text-[#FFD700]">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline>
                      <path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path>
                    </svg>
                  </span>
                </div>
                <h3 className="text-white font-medium">Automate Savings</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Set up automatic transfers to your savings account on payday to ensure consistent saving.
                </p>
              </div>
              
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center">
                  <span className="text-[#FFD700]">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10"></circle>
                      <path d="M8 14s1.5 2 4 2 4-2 4-2"></path>
                      <line x1="9" y1="9" x2="9.01" y2="9"></line>
                      <line x1="15" y1="9" x2="15.01" y2="9"></line>
                    </svg>
                  </span>
                </div>
                <h3 className="text-white font-medium">No-Spend Days</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Designate specific days each month as "no-spend days" to reduce unnecessary purchases.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Set Savings Goal Dialog */}
      <Dialog 
        open={isSettingGoal} 
        onOpenChange={setIsSettingGoal}
      >
        <DialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Set Monthly Savings Goal</DialogTitle>
            <DialogDescription className="text-[#CCCCCC]">
              Define how much you want to save this month
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="goal-amount" className="text-white">Goal Amount (₹)</Label>
              <Input
                id="goal-amount"
                type="number"
                min="0.01"
                step="0.01"
                disabled={setSavingsGoalMutation.isPending}
                placeholder="Enter amount"
                value={goalAmount}
                onChange={(e) => setGoalAmount(e.target.value)}
                className="bg-[#2D2D2D] border-[#444] text-white"
              />
            </div>
            
            <div className="bg-[#2D2D2D]/50 p-3 rounded-md text-[#CCCCCC] text-sm">
              <div className="flex justify-between mb-1">
                <span>Current Monthly Income:</span>
                <span className="text-white font-mono">
                  {isFinancialDataLoading
                    ? "Loading..."
                    : isFinancialDataError
                      ? "Unavailable"
                      : formatCurrency(summary.totalIncome)}
                </span>
              </div>
              <div className="flex justify-between mb-1">
                <span>Current Monthly Expenses:</span>
                <span className="text-white font-mono">
                  {isFinancialDataLoading
                    ? "Loading..."
                    : isFinancialDataError
                      ? "Unavailable"
                      : formatCurrency(summary.totalExpenses)}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-[#444]">
                <span>Available for Savings:</span>
                <span className="text-[#4CAF50] font-mono">
                  {isFinancialDataLoading
                    ? "Loading..."
                    : isFinancialDataError
                      ? "Unavailable"
                      : formatCurrency(actualSavings)}
                </span>
              </div>
            </div>
          </div>
          
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => setIsSettingGoal(false)}
              className="bg-transparent border-[#444] text-[#CCCCCC] hover:bg-[#2D2D2D] hover:text-white"
            >
              Cancel
            </Button>
            <Button 
              className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200]"
              onClick={handleSetGoal}
              disabled={
                setSavingsGoalMutation.isPending ||
                isFinancialDataLoading ||
                isFinancialDataError
              }
            >
              {setSavingsGoalMutation.isPending ? "Saving..." : "Set Goal"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default SavingsPage;
