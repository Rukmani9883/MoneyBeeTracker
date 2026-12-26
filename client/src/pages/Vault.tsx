import { useState, useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { VaultGoal, VaultTransaction } from "@shared/schema";
import { apiRequest, getUserFriendlyErrorMessage } from "@/lib/queryClient";
import { formatCurrency, formatDateRelative } from "@/lib/utils";
import ProgressBar from "@/components/ProgressBar";
import { useToast } from "@/hooks/use-toast";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Plus,
  Target,
  ArrowUp,
  ArrowDown,
  Trash2,
  PiggyBank,
  History,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight
} from "lucide-react";
import GoalForm from "@/components/GoalForm";
import { notifyFinancialDataChanged } from "@/lib/eventUtils";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

function ExpandableVaultPurpose({
  purpose,
}: {
  purpose?: string | null;
}) {
  const fullText = purpose?.trim()
    ? `Purpose: ${purpose.trim()}`
    : "No purpose";

  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);

  const [expanded, setExpanded] = useState(false);
  const [visibleText, setVisibleText] = useState(fullText);
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    setExpanded(false);
  }, [fullText]);

  useEffect(() => {
    const container = containerRef.current;
    const measure = measureRef.current;

    if (!container || !measure) return;

    const updateVisibleText = () => {
      const availableWidth = container.clientWidth;

      if (availableWidth <= 0) return;

      measure.textContent = fullText;

      if (measure.getBoundingClientRect().width <= availableWidth) {
        setVisibleText(fullText);
        setHasOverflow(false);
        return;
      }

      const words = fullText.split(/\s+/);
      let shortened = "";

      for (const word of words) {
        const candidate = shortened
          ? `${shortened} ${word}`
          : word;

        measure.textContent = `${candidate}...more`;

        if (
          measure.getBoundingClientRect().width >
          availableWidth
        ) {
          break;
        }

        shortened = candidate;
      }

      setVisibleText(shortened);
      setHasOverflow(true);
    };

    updateVisibleText();

    const observer = new ResizeObserver(updateVisibleText);
    observer.observe(container);

    return () => observer.disconnect();
  }, [fullText]);

  return (
    <>
      {/* Mobile purpose */}
      <div
        ref={containerRef}
        className="relative min-w-0 text-[#CCCCCC] text-xs leading-4 md:hidden"
      >
        <span
          ref={measureRef}
          aria-hidden="true"
          className="absolute invisible pointer-events-none whitespace-pre w-max"
        />

        <div
          className={
            expanded
              ? "break-words"
              : "whitespace-nowrap overflow-hidden"
          }
        >
          {expanded ? fullText : visibleText}

          {hasOverflow && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(value => !value)}
              className="text-[#C9B96B] text-xs font-normal hover:text-[#E0CF80] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#C9B96B]"
            >
              {expanded ? "...less" : "...more"}
            </button>
          )}
        </div>
      </div>

      {/* Desktop purpose */}
      <p
        className="hidden md:block text-[#CCCCCC] text-xs leading-4 truncate"
        title={fullText}
      >
        {fullText}
      </p>
    </>
  );
}

interface VaultPageProps {
  userId: number;
}

const VaultPage = ({ userId }: VaultPageProps) => {
    const prefersReducedMotion = useReducedMotion();
  const [isAddingGoal, setIsAddingGoal] = useState(false);
  const [isAddingFunds, setIsAddingFunds] = useState(false);
  const [isWithdrawingFunds, setIsWithdrawingFunds] = useState(false);
  const [selectedGoalId, setSelectedGoalId] = useState<number | null>(null);
  const [fundAmount, setFundAmount] = useState("");
  const [withdrawalPurpose, setWithdrawalPurpose] = useState("");
  const [withdrawalDestination, setWithdrawalDestination] = useState<"expense" | "return">("expense");
  const [deletingGoalId, setDeletingGoalId] = useState<number | null>(null);
    const [historyMonth, setHistoryMonth] = useState(() => {
    const now = new Date(
      Date.now() + 330 * 60 * 1000
    );

    return `${now.getUTCFullYear()}-${String(
      now.getUTCMonth() + 1
    ).padStart(2, "0")}`;
  });

  const [historyYear, historyMonthNumber] = historyMonth.split("-").map(Number);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const refreshFinancialData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["/api/vault-goals"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/dashboard/summary"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/vault-transactions"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/savings"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/expenses"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/expenses/summary"]
      })
    ]);

    notifyFinancialDataChanged();
  };

  // Get vault goals
  const { data: goals, isLoading } = useQuery<VaultGoal[]>({
    queryKey: ['/api/vault-goals', { userId }],
    queryFn: async () => {
      const res = await fetch(`/api/vault-goals?userId=${userId}`);
      if (!res.ok) throw new Error('Failed to fetch vault goals');
      return res.json();
    }
  });

    // Get monthly Vault transaction history
  const {
    data: vaultHistory,
    isLoading: isHistoryLoading,
    isError: isHistoryError,
    refetch: refetchHistory
  } = useQuery<VaultTransaction[]>({
    queryKey: [
      "/api/vault-transactions",
      {
        userId,
        month: historyMonthNumber,
        year: historyYear
      }
    ],
    queryFn: async () => {
      const res = await fetch(
        `/api/vault-transactions?month=${historyMonthNumber}&year=${historyYear}`,
        {
          credentials: "include"
        }
      );

      if (!res.ok) {
        throw new Error(
          "Failed to fetch Vault transaction history"
        );
      }

      return res.json();
    },
    enabled:
      Number.isInteger(historyMonthNumber) &&
      historyMonthNumber >= 1 &&
      historyMonthNumber <= 12 &&
      Number.isInteger(historyYear) &&
      historyYear >= 1900 &&
      historyYear <= 9999
  });

    const deletingGoal = goals?.find(
    goal => goal.id === deletingGoalId
  );

  const deletingGoalBalance = deletingGoal?.currentAmount || 0;

  // Add funds mutation
  const addFundsMutation = useMutation({
    mutationFn: async ({
      goalId,
      amount
    }: {
      goalId: number;
      amount: number;
    }) => {
      return apiRequest(
        "POST",
        `/api/vault-goals/${goalId}/add-funds`,
        { amount }
      );
    },
    onSuccess: async () => {
      await refreshFinancialData();

      toast({
        title: "Funds added",
        description:
          "Funds have been successfully added to your goal.",
        variant: "default",
      });

      setIsAddingFunds(false);
      setFundAmount("");
      setSelectedGoalId(null);
    },
    onError: (error) => {
      toast({
        title: "Unable to add funds",
        description: getUserFriendlyErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  // Withdraw funds mutation
  const withdrawFundsMutation = useMutation({
    mutationFn: async ({
      goalId,
      amount,
      purpose,
      destination
    }: {
      goalId: number;
      amount: number;
      purpose?: string;
      destination: "expense" | "return";
    }) => {
      return apiRequest(
        "POST",
        `/api/vault-goals/${goalId}/withdraw-funds`,
        { amount, purpose, destination }
      );
    },
    onSuccess: async () => {
      await refreshFinancialData();

      toast({
        title: "Funds withdrawn",
        description:
          "Funds have been successfully withdrawn from your goal.",
        variant: "default",
      });

      setIsWithdrawingFunds(false);
      setFundAmount("");
      setWithdrawalPurpose("");
      setWithdrawalDestination("expense");
      setSelectedGoalId(null);
    },
    onError: (error) => {
      toast({
        title: "Unable to withdraw funds",
        description: getUserFriendlyErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  // Delete goal mutation
  const deleteGoalMutation = useMutation({
    mutationFn: async ({
      goalId,
      action
    }: {
      goalId: number;
      action?: "return" | "expense";
    }) => {
      return apiRequest(
        "DELETE",
        `/api/vault-goals/${goalId}`,
        action ? { action } : null
      );
    },
    onSuccess: async (_, variables) => {
      await refreshFinancialData();

      const description =
        variables.action === "return"
          ? "Goal deleted. Your funds have been moved to Monthly Savings."
          : "The goal has been deleted successfully.";

      toast({
        title: "Goal deleted",
        description,
        variant: "default",
      });

      setDeletingGoalId(null);
    },
    onError: (error) => {
      toast({
        title: "Unable to delete goal",
        description: getUserFriendlyErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  const handleAddFunds = () => {
    if (!selectedGoalId || addFundsMutation.isPending) return;

    const amount = Number(fundAmount);

    if (!Number.isFinite(amount) || amount <= 0) {
      toast({
        title: "Invalid amount",
        description: "Please enter an amount greater than zero.",
        variant: "destructive",
      });
      return;
    }

    addFundsMutation.mutate({
      goalId: selectedGoalId,
      amount
    });
  };

  const handleWithdrawFunds = () => {
    if (!selectedGoalId || withdrawFundsMutation.isPending) return;

    const amount = Number(fundAmount);

    if (!Number.isFinite(amount) || amount <= 0) {
      toast({
        title: "Invalid amount",
        description: "Please enter an amount greater than zero.",
        variant: "destructive",
      });
      return;
    }

    const selectedGoal = goals?.find(
      g => g.id === selectedGoalId
    );

    if (!selectedGoal) {
      toast({
        title: "Goal unavailable",
        description: "Please select a valid Vault goal.",
        variant: "destructive",
      });
      return;
    }

    if (amount > (selectedGoal.currentAmount || 0)) {
      toast({
        title: "Insufficient funds",
        description:
          "You cannot withdraw more than the available balance in this goal.",
        variant: "destructive",
      });
      return;
    }

    withdrawFundsMutation.mutate({
      goalId: selectedGoalId,
      amount,
      purpose: withdrawalPurpose.trim() || undefined,
      destination: withdrawalDestination
    });
  };

  const handleDeleteGoal = (
    action?: "return" | "expense"
  ) => {
    if (!deletingGoalId || deleteGoalMutation.isPending) return;

    if (!deletingGoal) {
      toast({
        title: "Goal unavailable",
        description: "The selected Vault goal could not be found.",
        variant: "destructive",
      });
      return;
    }

    if (deletingGoalBalance > 0 && !action) {
      toast({
        title: "Choose a fund destination",
        description:
          "Please choose what happens to the remaining funds.",
        variant: "destructive",
      });
      return;
    }

    deleteGoalMutation.mutate({
      goalId: deletingGoalId,
      action
    });
  };

    // Vault transaction display labels
  const getTransactionLabel = (type: string) => {
    switch (type) {
      case "addition":
        return "Funds Added";
      case "withdrawal":
        return "Funds Withdrawn";
      case "return":
        return "Returned to Savings";
      case "deletion_expense":
        return "Recorded as Expense";
      default:
        return "Vault Transaction";
    }
  };

  const formatTransactionDate = (
    date: Date | string
  ) => {
    return new Date(date).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata"
    });
  };

  // Calculate total vault amount
  const totalVaultAmount = goals?.reduce((sum, goal) => sum + (goal.currentAmount || 0), 0) || 0;

  // Data for pie chart
  const pieChartData = goals?.map(goal => ({
    name: goal.name,
    value: goal.currentAmount
  })) || [];

  const COLORS = ['#4CAF50', '#2196F3', '#FFD700', '#FF9800', '#9C27B0', '#E91E63'];

    // Monthly Vault transaction totals
  const monthlyVaultAdded = (vaultHistory || [])
    .filter(transaction => transaction.type === "addition")
    .reduce(
      (sum, transaction) => sum + transaction.amount,
      0
    );

  const monthlyVaultExpenses = (vaultHistory || [])
    .filter(
      transaction =>
        transaction.type === "withdrawal" ||
        transaction.type === "deletion_expense"
    )
    .reduce(
      (sum, transaction) => sum + transaction.amount,
      0
    );

  const monthlyVaultReturned = (vaultHistory || [])
    .filter(transaction => transaction.type === "return")
    .reduce(
      (sum, transaction) => sum + transaction.amount,
      0
    );

  return (
    <>
      <Header
        title="Vault"
        userId={userId}
        onAdd={() => setIsAddingGoal(true)}
        addLabel="Add New Goal"
      />
      
      <div className="p-4 md:p-6 fade-in">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
          <Card className="bg-[#1E1E1E] border-[#2D2D2D] md:col-span-2">
            <CardHeader className="p-3 md:p-6">
              <div className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-white text-lg md:text-xl font-semibold">
                  Future Goals & Funds
                </CardTitle>
            
                <Button
                  className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200] shrink-0 h-8 md:h-10 px-2.5 md:px-4 text-xs md:text-sm"
                  onClick={() => setIsAddingGoal(true)}
                  aria-label="Add New Goal"
                >
                  <Plus className="h-4 w-4 mr-1 md:mr-2" />
                  <span className="md:hidden">Add</span>
                  <span className="hidden md:inline">Add New Goal</span>
                </Button>
              </div>
            
              <CardDescription className="text-[#CCCCCC] text-xs md:text-sm">
                Track your progress towards your financial goals
              </CardDescription>
            </CardHeader>      
            <CardContent className="p-3 md:p-6 pt-0 md:pt-0">
              {isLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <Card key={i} className="bg-[#2D2D2D] border-[#444] animate-pulse">
                      <CardContent className="p-6">
                        <div className="h-5 bg-[#3D3D3D] rounded w-3/4 mb-4"></div>
                        <div className="h-8 bg-[#3D3D3D] rounded w-1/2 mb-4"></div>
                        <div className="h-2 bg-[#3D3D3D] rounded w-full mb-2"></div>
                        <div className="h-4 bg-[#3D3D3D] rounded w-full"></div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : goals && goals.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {goals.map(goal => {
                    const progressPercentage = Math.round(((goal.currentAmount || 0) / goal.targetAmount) * 100);
                    const formattedCurrent = formatCurrency(goal.currentAmount || 0);
                    const formattedTarget = formatCurrency(goal.targetAmount);
                    
                    return (
                      <Card
                        key={goal.id}
                        className="bg-[#2D2D2D] border-[#444] flex flex-col min-w-0"
                      >
                       <CardContent className="p-4 flex flex-col flex-1 min-w-0 gap-3">
                          <div className="flex justify-between items-start gap-2">
                            <h3 className="text-white font-semibold text-lg">{goal.name}</h3>
                            <Button 
                              variant="ghost" 
                              size="icon"
                              className="h-8 w-8 text-[#CCCCCC] hover:text-[#F44336] hover:bg-[#3D3D3D]"
                              onClick={() => setDeletingGoalId(goal.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                          
                          <div className="flex justify-between items-center gap-2 text-xs xl:text-sm">
                            <span className="text-[#CCCCCC] shrink-0">
                              Progress
                            </span>
                            <span className="text-[#CCCCCC] font-mono text-right whitespace-nowrap">
                              {formattedCurrent} / {formattedTarget}
                            </span>
                          </div>
                          
                          <ProgressBar 
                            percentage={progressPercentage}
                            color={
                              progressPercentage >= 100 ? "#4CAF50" :
                              progressPercentage >= 50 ? "#FFD700" : "#2196F3"
                            }
                          />
                          
                          <div className="flex justify-between gap-2 text-xs">
                            <span className="text-[#999999]">{progressPercentage}% complete</span>
                            {goal.deadline && (
                              <span className="text-[#999999]">Due: {formatDateRelative(goal.deadline)}</span>
                            )}
                          </div>
                          
                          {goal.notes && (
                            <p className="text-[#CCCCCC] text-sm italic break-words">"{goal.notes}"</p>
                          )}
                          
                          <div className="flex gap-2 mt-auto">
                            <Button 
                              className="flex-1 bg-[#4CAF50] hover:bg-[#3D9140] text-white"
                              onClick={() => {
                                setSelectedGoalId(goal.id);
                                setIsAddingFunds(true);
                              }}
                            >
                              <ArrowUp className="h-4 w-4 mr-2" />
                              Add
                            </Button>
                            <Button 
                              className="flex-1 bg-[#F44336] hover:bg-[#D32F2F] text-white"
                              onClick={() => {
                                setSelectedGoalId(goal.id);
                                setFundAmount("");
                                setWithdrawalPurpose("");
                                setWithdrawalDestination("expense");
                                setIsWithdrawingFunds(true);
                              }}
                              disabled={goal.currentAmount <= 0}
                            >
                              <ArrowDown className="h-4 w-4 mr-2" />
                              Withdraw
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-10">
                  <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#2D2D2D] mb-4">
                    <PiggyBank className="h-6 w-6 text-[#FFD700]" />
                  </div>
                  <h3 className="text-white text-lg font-medium mb-2">No goals yet</h3>
                  <p className="text-[#CCCCCC] mb-4">Start creating financial goals to save for future plans</p>
                  <Button 
                    className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200]"
                    onClick={() => setIsAddingGoal(true)}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Create Your First Goal
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="bg-[#1E1E1E] border-[#2D2D2D] min-w-0">
            <CardHeader>
              <CardTitle className="text-white text-xl font-semibold">
                Vault Summary
              </CardTitle>
              <CardDescription className="text-[#CCCCCC]">
                Overview of your savings goals
              </CardDescription>
            </CardHeader>
          
            <CardContent>
              <div className="h-64 relative">
                {totalVaultAmount > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieChartData}
                        cx="50%"
                        cy="50%"
                        innerRadius="58%"
                        outerRadius="82%"
                        dataKey="value"
                        nameKey="name"
                        startAngle={90}
                        endAngle={-270}
                        paddingAngle={
                          pieChartData.filter(goal => goal.value > 0).length > 1
                            ? 3
                            : 0
                        }
                        stroke="none"
                        cornerRadius={5}
                        isAnimationActive={!prefersReducedMotion}
                        animationBegin={0}
                      >
                        {pieChartData.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={COLORS[index % COLORS.length]}
                          />
                        ))}
                      </Pie>
          
                      <Tooltip
                        formatter={(value) => {
                          const amount = Number(value);
                          const percentage = totalVaultAmount > 0
                            ? ((amount / totalVaultAmount) * 100).toFixed(1)
                            : "0";
          
                          return `${formatCurrency(amount)} (${percentage}%)`;
                        }}
                        contentStyle={{
                          backgroundColor: "#2D2D2D",
                          border: "1px solid #444",
                          borderRadius: "8px",
                          color: "#F5F5F5"
                        }}
                        itemStyle={{ color: "#FFFFFF" }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={[{ name: "Empty", value: 1 }]}
                        cx="50%"
                        cy="50%"
                        innerRadius="58%"
                        outerRadius="82%"
                        dataKey="value"
                        fill="#2D2D2D"
                        stroke="none"
                        isAnimationActive={false}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
          
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-[#CCCCCC] text-xs">
                    Total in Vault
                  </span>
          
                  <span className="text-white text-lg font-mono font-semibold">
                    {formatCurrency(totalVaultAmount)}
                  </span>
          
                  <span className="text-[#999999] text-xs mt-1">
                    {pieChartData.length} {pieChartData.length === 1 ? "savings goal" : "savings goals"}
                  </span>
                </div>
              </div>
          
              <div className="mt-4 space-y-3">
                {pieChartData.map((goal, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{
                          backgroundColor: COLORS[index % COLORS.length]
                        }}
                      />
          
                      <div className="min-w-0">
                        <p className="text-sm text-[#CCCCCC] break-words">
                          {goal.name}
                        </p>
          
                        <p className="text-xs text-[#999999]">
                          {totalVaultAmount > 0
                            ? ((goal.value / totalVaultAmount) * 100).toFixed(1)
                            : "0"}%
                        </p>
                      </div>
                    </div>
          
                    <span className="text-sm font-mono text-white text-right max-w-[50%] break-all">
                      {formatCurrency(goal.value)}
                    </span>
                  </div>
                ))}
              </div>
          
              <Button
                className="w-full mt-6 bg-[#2D2D2D] hover:bg-[#3D3D3D] text-[#CCCCCC]"
                onClick={() => setIsAddingGoal(true)}
              >
                <Target className="h-4 w-4 mr-2" />
                Create New Goal
              </Button>
            </CardContent>
          </Card>
        </div>

                {/* Monthly Vault Transaction History */}
        <Card className="bg-[#1E1E1E] border-[#2D2D2D] mb-6">
          <CardHeader className="p-4 md:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="min-w-0">
                <CardTitle className="text-white text-lg md:text-xl font-semibold flex items-center gap-2">
                  <History className="h-5 w-5 text-[#FFD700] shrink-0" />
                  Vault Transaction History
                </CardTitle>

                <CardDescription className="text-[#CCCCCC] mt-1">
                  Track monthly contributions, withdrawals
                  and returned funds
                </CardDescription>
              </div>

              <Input
                type="month"
                dir="ltr"
                aria-label="Select transaction history month"
                value={historyMonth}
                min="1900-01"
                max="9999-12"
                onChange={(e) => {
                  if (e.target.value) {
                    setHistoryMonth(e.target.value);
                  }
                }}
                className="relative bg-[#2D2D2D] border-[#444] text-white w-full sm:w-44 shrink-0 text-left pr-10
                  [&::-webkit-datetime-edit]:text-left
                  [&::-webkit-calendar-picker-indicator]:absolute
                  [&::-webkit-calendar-picker-indicator]:right-3
                  [&::-webkit-calendar-picker-indicator]:top-1/2
                  [&::-webkit-calendar-picker-indicator]:-translate-y-1/2
                  [&::-webkit-calendar-picker-indicator]:m-0
                  [&::-webkit-calendar-picker-indicator]:cursor-pointer"
              />
            </div>
          </CardHeader>

          <CardContent className="p-4 md:p-6 pt-0 md:pt-0">

            {isHistoryLoading ? (
              <div className="space-y-3 animate-pulse">
                {[1, 2, 3].map(index => (
                  <div
                    key={index}
                    className="h-16 bg-[#2D2D2D] rounded-lg"
                  />
                ))}
              </div>
            ) : isHistoryError ? (
              <div className="text-center py-8">
                <p className="text-[#CCCCCC] text-sm mb-3">
                  Unable to load Vault transaction history.
                </p>

                <Button
                  variant="outline"
                  className="bg-[#2D2D2D] border-[#444] text-white hover:bg-[#3D3D3D]"
                  onClick={() => refetchHistory()}
                >
                  Try Again
                </Button>
              </div>
            ) : (
              <>
                {/* Mobile monthly transaction totals */}
                <div className="grid grid-cols-2 gap-3 mb-6 sm:hidden">
                
                  {/* Returned to Savings */}
                  <div className="col-span-2 min-w-0 bg-[#202D38] border border-[#29455E] rounded-xl p-3 flex items-center gap-3">
                
                    <div className="bg-[#29455E] rounded-lg p-2.5 shrink-0">
                      <Wallet className="h-5 w-5 text-[#2196F3]" />
                    </div>
                
                    <div className="flex flex-1 min-w-0 items-center justify-between gap-2">
                      <p className="text-[#CCCCCC] text-xs font-medium">
                        Returned to Savings
                      </p>
                
                      <p className="text-[#2196F3] font-mono font-semibold text-base text-right min-w-0 break-all">
                        {formatCurrency(monthlyVaultReturned)}
                      </p>
                    </div>
                
                  </div>
                
                  {/* Funds Added */}
                  <div className="min-w-0 bg-[#202F24] border border-[#304D36] rounded-xl p-3 flex flex-col gap-2">
                
                    <div className="bg-[#304D36] rounded-lg p-2 w-fit">
                      <ArrowDownLeft className="h-5 w-5 text-[#4CAF50]" />
                    </div>
                
                    <p className="text-[#CCCCCC] text-xs font-medium">
                      Funds Added
                    </p>
                
                    <p className="text-[#4CAF50] font-mono font-semibold text-lg break-all mt-auto">
                      {formatCurrency(monthlyVaultAdded)}
                    </p>
                
                  </div>
                
                  {/* Vault Expenses */}
                  <div className="min-w-0 bg-[#342323] border border-[#54302E] rounded-xl p-3 flex flex-col gap-2">
                
                    <div className="bg-[#54302E] rounded-lg p-2 w-fit">
                      <ArrowUpRight className="h-5 w-5 text-[#F44336]" />
                    </div>
                
                    <p className="text-[#CCCCCC] text-xs font-medium">
                      Vault Expenses
                    </p>
                
                    <p className="text-[#F44336] font-mono font-semibold text-lg break-all mt-auto">
                      {formatCurrency(monthlyVaultExpenses)}
                    </p>
                
                  </div>
                
                </div>
                
                {/* Desktop monthly transaction totals */}
                <div className="hidden sm:grid sm:grid-cols-3 gap-3 mb-6">
                
                  {/* Funds Added */}
                  <div className="min-w-0 bg-[#202F24] border border-[#304D36] rounded-xl p-4 flex flex-col gap-3">
                
                    <div className="flex items-center gap-3">
                      <div className="bg-[#304D36] rounded-lg p-2 shrink-0">
                        <ArrowDownLeft className="h-5 w-5 text-[#4CAF50]" />
                      </div>
                
                      <p className="text-[#CCCCCC] text-xs font-medium">
                        Funds Added
                      </p>
                    </div>
                
                    <p className="text-[#4CAF50] font-mono font-semibold text-lg break-all mt-auto">
                      {formatCurrency(monthlyVaultAdded)}
                    </p>
                
                  </div>
                
                  {/* Vault Expenses */}
                  <div className="min-w-0 bg-[#342323] border border-[#54302E] rounded-xl p-4 flex flex-col gap-3">
                
                    <div className="flex items-center gap-3">
                      <div className="bg-[#54302E] rounded-lg p-2 shrink-0">
                        <ArrowUpRight className="h-5 w-5 text-[#F44336]" />
                      </div>
                
                      <p className="text-[#CCCCCC] text-xs font-medium">
                        Vault Expenses
                      </p>
                    </div>
                
                    <p className="text-[#F44336] font-mono font-semibold text-lg break-all mt-auto">
                      {formatCurrency(monthlyVaultExpenses)}
                    </p>
                
                  </div>
                
                  {/* Returned to Savings */}
                  <div className="min-w-0 bg-[#202D38] border border-[#29455E] rounded-xl p-4 flex flex-col gap-3">
                
                    <div className="flex items-center gap-3">
                      <div className="bg-[#29455E] rounded-lg p-2 shrink-0">
                        <Wallet className="h-5 w-5 text-[#2196F3]" />
                      </div>
                
                      <p className="text-[#CCCCCC] text-xs font-medium">
                        Returned to Savings
                      </p>
                    </div>
                
                    <p className="text-[#2196F3] font-mono font-semibold text-lg break-all mt-auto">
                      {formatCurrency(monthlyVaultReturned)}
                    </p>
                
                  </div>
                
                </div>

                {vaultHistory && vaultHistory.length > 0 ? (
                  <div
                    key={historyMonth}
                    className={`space-y-3 ${
                      vaultHistory.length > 4
                        ? "max-h-[500px] md:max-h-[532px] overflow-y-auto pr-2 [scrollbar-width:thin] [scrollbar-color:#B39B30_#2D2D2D]"
                        : ""
                    }`}
                  >
                    {vaultHistory.map(transaction => {
                      const isAddition =
                        transaction.type === "addition";

                      const isReturn =
                        transaction.type === "return";

                      const transactionColor = isAddition
                        ? "text-[#4CAF50]"
                        : isReturn
                          ? "text-[#2196F3]"
                          : "text-[#F44336]";

                      return (
                        <div
                          key={transaction.id}
                          className="bg-[#2D2D2D] border border-[#444] rounded-lg p-3 md:p-4 min-h-[116px] md:min-h-[124px] min-w-0"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                      
                            <div
                              className={`bg-[#1E1E1E] rounded-full p-2 shrink-0 ${transactionColor}`}
                            >
                              {isAddition ? (
                                <ArrowUp className="h-4 w-4" />
                              ) : (
                                <ArrowDown className="h-4 w-4" />
                              )}
                            </div>
                      
                            <div className="flex-1 min-w-0">
                      
                              <div className="flex items-start justify-between gap-2">
                      
                                <div className="min-w-0 flex-1">
                                  <p className="text-white font-medium text-sm leading-5 truncate">
                                    {transaction.goalName}
                                  </p>
                      
                                  <p
                                    className={`text-xs leading-4 mt-1 ${transactionColor}`}
                                  >
                                    {getTransactionLabel(transaction.type)}
                                  </p>
                                </div>
                      
                                <span
                                  className={`font-mono font-semibold text-sm text-right max-w-[45%] break-all ${transactionColor}`}
                                >
                                  {isAddition ? "+" : "-"}
                                  {formatCurrency(transaction.amount)}
                                </span>
                      
                              </div>
                      
                              <div className="mt-2">
                                <ExpandableVaultPurpose
                                  purpose={transaction.purpose}
                                />
                              </div>
                      
                              <p className="text-[#999999] text-xs leading-4 mt-2">
                                {formatTransactionDate(transaction.date)}
                              </p>
                      
                            </div>
                      
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-10">
                    <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#2D2D2D] mb-4">
                      <History className="h-6 w-6 text-[#FFD700]" />
                    </div>

                    <h3 className="text-white font-medium mb-2">
                      No Vault transactions
                    </h3>

                    <p className="text-[#999999] text-sm">
                      No Vault transactions were recorded
                      for the selected month.
                    </p>
                  </div>
                )}
              </>
            )}

          </CardContent>
        </Card>

        <Card className="bg-[#1E1E1E] border-[#2D2D2D] mb-6">
          <CardHeader>
            <CardTitle className="text-white text-xl font-semibold">Goal Setting Tips</CardTitle>
            <CardDescription className="text-[#CCCCCC]">
              How to set and achieve your financial goals
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center text-[#FFD700]">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                  </svg>
                </div>
                <h3 className="text-white font-medium">Be Specific</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Set clear, specific goals with definite amounts and deadlines instead of vague targets.
                </p>
              </div>
              
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center text-[#FFD700]">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="4" y1="21" x2="4" y2="14"></line>
                    <line x1="4" y1="10" x2="4" y2="3"></line>
                    <line x1="12" y1="21" x2="12" y2="12"></line>
                    <line x1="12" y1="8" x2="12" y2="3"></line>
                    <line x1="20" y1="21" x2="20" y2="16"></line>
                    <line x1="20" y1="12" x2="20" y2="3"></line>
                    <line x1="1" y1="14" x2="7" y2="14"></line>
                    <line x1="9" y1="8" x2="15" y2="8"></line>
                    <line x1="17" y1="16" x2="23" y2="16"></line>
                  </svg>
                </div>
                <h3 className="text-white font-medium">Prioritize</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Focus on emergency funds and high-impact goals first before addressing other desires.
                </p>
              </div>
              
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center text-[#FFD700]">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 11-5.93-9.14"></path>
                    <polyline points="22 4 12 14.01 9 11.01"></polyline>
                  </svg>
                </div>
                <h3 className="text-white font-medium">Small Steps</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Break large goals into smaller milestones to maintain motivation and track progress effectively.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Add Goal Dialog */}
      <Dialog 
        open={isAddingGoal} 
        onOpenChange={setIsAddingGoal}
      >
        <DialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create New Goal</DialogTitle>
            <DialogDescription className="text-[#CCCCCC]">
              Add a new financial goal to your vault
            </DialogDescription>
          </DialogHeader>
          
          <GoalForm 
            userId={userId} 
            onClose={() => setIsAddingGoal(false)}
            onSuccess={() => {
              setIsAddingGoal(false);
              queryClient.invalidateQueries({ queryKey: ['/api/vault-goals'] });
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Add Funds Dialog */}
      <Dialog 
        open={isAddingFunds}
        onOpenChange={(open) => {
          if (addFundsMutation.isPending) return;

          if (!open) {
            setIsAddingFunds(false);
            setSelectedGoalId(null);
            setFundAmount("");
          }
        }}
      >
        <DialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Funds to Goal</DialogTitle>
            <DialogDescription className="text-[#CCCCCC]">
              Add money to your savings goal from your available
              Monthly Savings for the current month.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="fund-amount">Amount (₹)</Label>
              <Input
                id="fund-amount"
                type="number"
                min="0.01"
                step="0.01"
                placeholder="Enter amount to add"
                value={fundAmount}
                onChange={(e) => setFundAmount(e.target.value)}
                disabled={addFundsMutation.isPending}
                className="bg-[#2D2D2D] border-[#444] text-white"
              />
            </div>

            {selectedGoalId && goals && (
              <div className="bg-[#2D2D2D]/50 p-3 rounded-md">
                <div className="text-[#CCCCCC] text-sm">
                  <span>Selected Goal: </span>
                  <span className="text-white font-medium">
                    {goals.find(g => g.id === selectedGoalId)?.name}
                  </span>
                </div>
                <div className="flex justify-between text-[#CCCCCC] text-sm mt-1">
                  <span>Current Amount:</span>
                  <span className="text-white font-mono">
                    {formatCurrency(goals.find(g => g.id === selectedGoalId)?.currentAmount || 0)}
                  </span>
                </div>
                <div className="flex justify-between text-[#CCCCCC] text-sm mt-1">
                  <span>Target:</span>
                  <span className="text-white font-mono">
                    {formatCurrency(goals.find(g => g.id === selectedGoalId)?.targetAmount || 0)}
                  </span>
                </div>
              </div>
            )}
          </div>
          
          <div className="flex justify-end space-x-2 pt-2">
            <Button 
              variant="outline" 
              onClick={() => {
                setIsAddingFunds(false);
                setSelectedGoalId(null);
                setFundAmount("");
              }}
              disabled={addFundsMutation.isPending}
              className="bg-transparent border-[#444] text-[#CCCCCC] hover:bg-[#2D2D2D] hover:text-white"
            >
              Cancel
            </Button>
            <Button 
              className="bg-[#4CAF50] text-white hover:bg-[#3D9140]"
              onClick={handleAddFunds}
              disabled={addFundsMutation.isPending}
            >
              {addFundsMutation.isPending ? "Processing..." : "Add Funds"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Withdraw Funds Dialog */}
      <Dialog 
        open={isWithdrawingFunds}
        onOpenChange={(open) => {
          if (withdrawFundsMutation.isPending) return;

          if (!open) {
            setIsWithdrawingFunds(false);
            setSelectedGoalId(null);
            setFundAmount("");
            setWithdrawalPurpose("");
            setWithdrawalDestination("expense");
          }
        }}
      >
        <DialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Withdraw Funds from Goal</DialogTitle>
            <DialogDescription className="text-[#CCCCCC]">
              Withdraw money from your savings goal and
              choose where the funds should go.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="withdraw-amount">Amount (₹)</Label>
              <Input
                id="withdraw-amount"
                type="number"
                min="0.01"
                step="0.01"
                placeholder="Enter amount to withdraw"
                value={fundAmount}
                onChange={(e) => setFundAmount(e.target.value)}
                disabled={withdrawFundsMutation.isPending}
                className="bg-[#2D2D2D] border-[#444] text-white"
              />
            </div>

            <fieldset
              className="space-y-3"
              disabled={withdrawFundsMutation.isPending}
            >
              <legend className="text-sm font-medium text-white mb-2">
                Withdrawal Destination
              </legend>

              <label
                className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                  withdrawalDestination === "expense"
                    ? "border-[#F44336] bg-[#F44336]/10"
                    : "border-[#444] bg-[#2D2D2D]"
                }`}
              >
                <input
                  type="radio"
                  name="withdrawal-destination"
                  value="expense"
                  checked={withdrawalDestination === "expense"}
                  onChange={() =>
                    setWithdrawalDestination("expense")
                  }
                  className="mt-1 shrink-0 accent-[#F44336]"
                />

                <div className="min-w-0">
                  <p className="text-white text-sm font-medium">
                    Record as Expense
                  </p>

                  <p className="text-[#999999] text-xs mt-1">
                    Record the withdrawn amount as an expense
                    without deducting it again from Monthly Savings.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                  withdrawalDestination === "return"
                    ? "border-[#4CAF50] bg-[#4CAF50]/10"
                    : "border-[#444] bg-[#2D2D2D]"
                }`}
              >
                <input
                  type="radio"
                  name="withdrawal-destination"
                  value="return"
                  checked={withdrawalDestination === "return"}
                  onChange={() =>
                    setWithdrawalDestination("return")
                  }
                  className="mt-1 shrink-0 accent-[#4CAF50]"
                />

                <div className="min-w-0">
                  <p className="text-white text-sm font-medium">
                    Return to Monthly Savings
                  </p>

                  <p className="text-[#999999] text-xs mt-1">
                    Return the withdrawn amount to your
                    Monthly Savings for the current month.
                  </p>
                </div>
              </label>
            </fieldset>

            <div className="space-y-2">
              <Label htmlFor="withdrawal-purpose">
                Purpose (Optional)
              </Label>
              <Input
                id="withdrawal-purpose"
                type="text"
                placeholder={
                  withdrawalDestination === "expense"
                    ? "e.g. Travel booking, medical expenses"
                    : "e.g. Unused funds, change of plans"
                }
                value={withdrawalPurpose}
                onChange={(e) => setWithdrawalPurpose(e.target.value)}
                disabled={withdrawFundsMutation.isPending}
                className="bg-[#2D2D2D] border-[#444] text-white"
              />
              <p className="text-xs text-[#999999]">
                {withdrawalDestination === "expense"
                  ? "This purpose will appear in your Vault transaction history and expense records."
                  : "This purpose will appear in your Vault transaction history and Recent Transactions."}
              </p>
            </div>

            {selectedGoalId && goals && (
              <div className="bg-[#2D2D2D]/50 p-3 rounded-md">
                <div className="text-[#CCCCCC] text-sm">
                  <span>Selected Goal: </span>
                  <span className="text-white font-medium">
                    {goals.find(g => g.id === selectedGoalId)?.name}
                  </span>
                </div>
                <div className="flex justify-between text-[#CCCCCC] text-sm mt-1">
                  <span>Available to Withdraw:</span>
                  <span className="text-white font-mono">
                    {formatCurrency(goals.find(g => g.id === selectedGoalId)?.currentAmount || 0)}
                  </span>
                </div>
              </div>
            )}
          </div>
          
          <div className="flex justify-end space-x-2 pt-2">
            <Button 
              variant="outline" 
              onClick={() => {
                setIsWithdrawingFunds(false);
                setSelectedGoalId(null);
                setFundAmount("");
                setWithdrawalPurpose("");
                setWithdrawalDestination("expense");
              }}
              disabled={withdrawFundsMutation.isPending}
              className="bg-transparent border-[#444] text-[#CCCCCC] hover:bg-[#2D2D2D] hover:text-white"
            >
              Cancel
            </Button>
            <Button 
              className="bg-[#F44336] text-white hover:bg-[#D32F2F]"
              onClick={handleWithdrawFunds}
              disabled={withdrawFundsMutation.isPending}
            >
              {withdrawFundsMutation.isPending ? "Processing..." : "Withdraw Funds"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Goal Confirmation Dialog */}
      <AlertDialog
        open={deletingGoalId !== null}
        onOpenChange={(open) => {
          if (deleteGoalMutation.isPending) return;

          if (!open) {
            setDeletingGoalId(null);
          }
        }}
      >
        <AlertDialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-w-md max-h-[90dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Goal?</AlertDialogTitle>

            <AlertDialogDescription className="text-[#CCCCCC]">
              {deletingGoalBalance > 0
                ? "Choose what should happen to the remaining funds before deleting this goal."
                : "Are you sure you want to delete this goal? This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {deletingGoal && (
            <div className="bg-[#2D2D2D] rounded-lg p-4 space-y-2">
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-[#CCCCCC]">Goal:</span>
                <span className="text-white font-medium text-right break-words min-w-0">
                  {deletingGoal.name}
                </span>
              </div>

              <div className="flex justify-between gap-3 text-sm">
                <span className="text-[#CCCCCC]">
                  Remaining Balance:
                </span>
                <span className="text-[#FFD700] font-mono font-semibold">
                  {formatCurrency(deletingGoalBalance)}
                </span>
              </div>
            </div>
          )}

          {deletingGoalBalance > 0 && (
            <div className="space-y-3">
              <Button
                type="button"
                className="w-full bg-[#4CAF50] hover:bg-[#3D9140] text-white h-auto py-3 whitespace-normal"
                onClick={() => handleDeleteGoal("return")}
                disabled={deleteGoalMutation.isPending}
              >
                Return to Monthly Savings
              </Button>

              <p className="text-xs text-[#999999]">
                Return the remaining balance to your available
                Monthly Savings for the current month.
              </p>

              <Button
                type="button"
                className="w-full bg-[#F44336] hover:bg-[#D32F2F] text-white h-auto py-3 whitespace-normal"
                onClick={() => handleDeleteGoal("expense")}
                disabled={deleteGoalMutation.isPending}
              >
                Record as Expense
              </Button>

              <p className="text-xs text-[#999999]">
                Record the remaining balance as an expense without
                deducting it again from Monthly Savings.
              </p>
            </div>
          )}

          <p className="text-xs text-[#999999]">
            The goal will be permanently deleted, but its existing
            Vault transaction history will be preserved.
          </p>

          {deleteGoalMutation.isPending && (
            <p
              role="status"
              className="text-sm text-[#FFD700] text-center"
            >
              Processing...
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel
              className="bg-[#2D2D2D] text-white hover:bg-[#3D3D3D] border-[#444]"
              disabled={deleteGoalMutation.isPending}
            >
              Cancel
            </AlertDialogCancel>

            {deletingGoalBalance <= 0 && (
              <Button
                type="button"
                className="bg-[#F44336] text-white hover:bg-red-800"
                onClick={() => handleDeleteGoal()}
                disabled={
                  deleteGoalMutation.isPending || !deletingGoal
                }
              >
                Delete Goal
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default VaultPage;
