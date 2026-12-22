import { useEffect, useState, useCallback } from "react";
import ProgressBar from "./ProgressBar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { VaultGoal } from "@shared/schema";
import { Plus, Sparkles } from "lucide-react";
import { Link } from "wouter";
import GoalForm from "./GoalForm";
import { formatCurrency } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface VaultProps {
  userId: number;
  monthlySavings?: number;
  savingsLoading?: boolean;
  savingsError?: boolean;
}
const Vault = ({
  userId,
  monthlySavings,
  savingsLoading = false,
  savingsError = false
}: VaultProps) => {
  const [showGoalForm, setShowGoalForm] = useState(false);
  const queryClient = useQueryClient();

    // Current Vault funding period in Indian Standard Time
  const currentMonthLabel = new Date().toLocaleDateString(
    "en-IN",
    {
      month: "long",
      year: "numeric",
      timeZone: "Asia/Kolkata"
    }
  );
  
  const { data: goals, isLoading } = useQuery<VaultGoal[]>({
    queryKey: ['/api/vault-goals', { userId }],
    queryFn: async () => {
      const res = await fetch(`/api/vault-goals?userId=${userId}`);
      if (!res.ok) throw new Error('Failed to fetch goals');
      return res.json();
    }
  });

  // Sort goals by creation date, newest first
  const sortedGoals = [...(goals ?? [])].sort((a, b) => {
    const dateDifference =
      new Date(b.createdAt).getTime() -
      new Date(a.createdAt).getTime();

    return dateDifference || b.id - a.id;
  });

  // Display only the three newest goals
  const topGoals = sortedGoals.slice(0, 3);

  // Count additional goals not displayed on the Dashboard
  const remainingGoalsCount = Math.max(
    0,
    sortedGoals.length - topGoals.length
  );
  
  // Function to refresh goals data
  const refreshGoals = useCallback(() => {
    queryClient.invalidateQueries({ 
      queryKey: ['/api/vault-goals']
    });
  }, [queryClient]);
  
  // Listen for financial data changes
  useEffect(() => {
    const handleFinancialDataChanged = () => {
      console.log('Financial data changed, refreshing vault goals');
      refreshGoals();
    };
    
    // Add event listener
    window.addEventListener('financial-data-changed', handleFinancialDataChanged);
    
    // Clean up
    return () => {
      window.removeEventListener('financial-data-changed', handleFinancialDataChanged);
    };
  }, [refreshGoals]);

  if (isLoading) {
    return (
      <div className="bg-[#1E1E1E] rounded-xl p-5 shadow-lg animate-pulse">
        <div className="h-6 bg-[#2D2D2D] rounded w-1/3 mb-6"></div>
        {[1, 2, 3].map(i => (
          <div key={i} className="mb-4">
            <div className="h-4 bg-[#2D2D2D] rounded w-full mb-2"></div>
            <div className="h-2 bg-[#2D2D2D] rounded w-full mb-1"></div>
            <div className="h-4 bg-[#2D2D2D] rounded w-full"></div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="bg-[#1E1E1E] rounded-xl p-5 shadow-lg h-full">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-semibold text-white">Vault Goals</h3>
          <div className="flex items-center space-x-2">
            <button
              className="text-[#4CAF50] hover:text-green-400 transition-colors flex items-center"
              onClick={() => setShowGoalForm(true)}
              aria-label="Create new vault goal"
            >
              <Sparkles className="h-4 w-4 mr-1" />
              <span className="text-xs">Create New Goal</span>
            </button>
            <button 
              className="text-[#FFD700] hover:text-yellow-500 transition-colors" 
              onClick={() => setShowGoalForm(true)}
              aria-label="Add new vault goal"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>
        
        <div className="mb-4 bg-[#2D2D2D]/50 rounded-lg p-3 flex items-start text-sm">
          <Sparkles className="h-4 w-4 mr-2 mt-1 text-[#FFD700] shrink-0" />

          <div className="min-w-0 flex-1">
            <p className="text-[#CCCCCC]">
              Available Monthly Savings
            </p>

            <p className="text-xs text-[#999999] mt-1">
              {currentMonthLabel} · Current Month
            </p>

            <div className="mt-2" aria-live="polite">
              {savingsLoading ? (
                <div
                  role="status"
                  aria-label="Loading available savings"
                  className="h-5 w-24 bg-[#3D3D3D] rounded animate-pulse"
                />
              ) : savingsError ? (
                <p className="text-[#F44336] text-xs">
                  Unable to load available savings.
                </p>
              ) : typeof monthlySavings !== "number" ||
                !Number.isFinite(monthlySavings) ? (
                <p className="text-[#999999] text-xs">
                  Savings balance unavailable.
                </p>
              ) : (
                <p className="text-white font-mono font-semibold text-lg break-all">
                  {formatCurrency(monthlySavings)}
                </p>
              )}
            </div>
          </div>
        </div>
        
        {topGoals.length > 0 ? (
          topGoals.map(goal => {
            const currentAmount = goal.currentAmount || 0;
            const targetAmount = goal.targetAmount || 1; // prevent division by zero
            const progressPercentage = Math.min(100, Math.round((currentAmount / targetAmount) * 100));
            const formattedCurrent = formatCurrency(currentAmount);
            const formattedTarget = formatCurrency(targetAmount);
            
            // Calculate how much is needed to complete the goal
            const remainingAmount = Math.max(0, targetAmount - currentAmount);
            const remainingText = remainingAmount > 0 
              ? `${formatCurrency(remainingAmount)} to go` 
              : 'Goal achieved!';
            
            return (
              <div key={goal.id} className="mb-4">

                <div className="flex justify-between items-center gap-2 mb-1">
                  <span
                    className="text-white text-xs min-w-0 truncate"
                    title={goal.name}
                  >
                    {goal.name}
                  </span>
                  <span className="text-[11px] font-mono text-[#CCCCCC] text-right whitespace-nowrap shrink-0">
                    {formattedCurrent} / {formattedTarget}
                  </span>
                </div>

                <ProgressBar 
                  percentage={progressPercentage}
                  color={
                    progressPercentage >= 100 ? "#4CAF50" :
                    progressPercentage >= 70 ? "#FFD700" :
                    progressPercentage >= 40 ? "#2196F3" : "#FF9800"
                  }
                />
                <div className="flex justify-between items-center mt-1">
                  <span className="text-xs text-[#999999]">{progressPercentage}% complete</span>
                  <span className={`text-xs ${progressPercentage >= 100 ? 'text-[#4CAF50]' : 'text-[#FFD700]'}`}>
                    {remainingText}
                  </span>
                </div>
              </div>
            );
          })
        ) : (
          <div className="text-center py-4 text-[#CCCCCC]">
            <p>No vault goals yet</p>
            <p className="text-sm text-[#999999] mt-1">Add a goal to start tracking your savings targets</p>
          </div>
        )}
        
        {remainingGoalsCount > 0 && (
          <Link
            href="/vault"
            className="block w-full mt-3 py-2 text-center text-sm text-[#999999] hover:text-[#FFD700] transition-colors"
            aria-label={`View ${remainingGoalsCount} additional vault ${
              remainingGoalsCount === 1 ? "goal" : "goals"
            }`}
          >
            + {remainingGoalsCount} more{" "}
            {remainingGoalsCount === 1 ? "goal" : "goals"}
          </Link>
        )}
      </div>
      
      {/* Create New Goal dialog */}
      <Dialog open={showGoalForm} onOpenChange={setShowGoalForm}>
        <DialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-w-md max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold text-white">
              Create New Goal
            </DialogTitle>
          </DialogHeader>
      
          <GoalForm
            userId={userId}
            onClose={() => setShowGoalForm(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
};

export default Vault;
