import { useEffect, useState, useCallback } from "react";
import ProgressBar from "./ProgressBar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { VaultGoal } from "@shared/schema";
import { Plus, Sparkles } from "lucide-react";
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
}

const Vault = ({ userId, monthlySavings = 0 }: VaultProps) => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const { data: goals, isLoading } = useQuery<VaultGoal[]>({
    queryKey: ['/api/vault-goals', { userId }],
    queryFn: async () => {
      const res = await fetch(`/api/vault-goals?userId=${userId}`);
      if (!res.ok) throw new Error('Failed to fetch goals');
      return res.json();
    }
  });

  // Limit to top 3 goals for the dashboard view
  const topGoals = goals?.slice(0, 3) || [];
  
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
  
  // Get the current date for the allocation
  const currentMonth = new Date().toLocaleString('default', { month: 'long' });
  const currentYear = new Date().getFullYear();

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
        
        {monthlySavings > 0 && (
          <div className="mb-4 bg-[#2D2D2D]/50 rounded-lg p-3 flex items-center text-sm">
            <Sparkles className="h-4 w-4 mr-2 text-[#FFD700]" />
            <p className="text-[#CCCCCC]">
              Available to allocate: <span className="text-white font-medium">{formatCurrency(monthlySavings)}</span>
            </p>
          </div>
        )}
        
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
                <div className="flex justify-between items-center mb-1">
                  <span className="text-white text-sm">{goal.name}</span>
                  <span className="text-xs font-mono text-[#CCCCCC]">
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
        
        {goals && goals.length > 3 && (
          <button className="w-full mt-4 bg-[#2D2D2D] hover:bg-[#2D2D2D]/80 py-2 rounded-lg text-[#CCCCCC] text-sm transition-colors">
            View All Goals
          </button>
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
