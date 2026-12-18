import { useState } from "react";
import { useReducedMotion } from "framer-motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Income } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { formatCurrency, formatDateRelative } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import TransactionForm from "@/components/TransactionForm";
import DateSelector from "@/components/DateSelector";
import { notifyFinancialDataChanged } from "@/lib/eventUtils";
import { useAnimation } from "@/components/animations/AnimationProvider";
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogHeader, 
  DialogTitle 
} from "@/components/ui/dialog";
import { 
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Pencil, Trash2, Plus, Filter, Calendar } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface IncomePageProps {
  userId: number;
}

const IncomePage = ({ userId }: IncomePageProps) => {
  const prefersReducedMotion = useReducedMotion();
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingIncome, setEditingIncome] = useState<Income | null>(null);
  const [deletingIncomeId, setDeletingIncomeId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState("all");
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
  const { showAnimation } = useAnimation();

  const refreshFinancialData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["/api/incomes"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/dashboard/summary"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/transactions"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/transactions/recent"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/savings"]
      })
    ]);

    notifyFinancialDataChanged();
  };

  const { data: incomes, isLoading } = useQuery<Income[]>({
    queryKey: [
      '/api/incomes',
      userId,
      selectedMonth,
      selectedYear
    ],
    queryFn: async () => {
      // For JavaScript, months are 0-based (0 = January, 11 = December)
      // But the API expects 1-based months, so we add 1 to selectedMonth
      const jsMonth = selectedMonth + 1;
      const res = await fetch(`/api/incomes?userId=${userId}&month=${jsMonth}&year=${selectedYear}`);
      if (!res.ok) throw new Error('Failed to fetch incomes');
      return res.json();
    },
    refetchOnMount: true,
    staleTime: 0,
  });
  
  const handleDateChange = (month: number, year: number) => {
    setSelectedMonth(month);
    setSelectedYear(year);
  };

  const deleteIncomeMutation = useMutation({
    mutationFn: async (income: Income) => {
      return apiRequest(`/api/incomes/${income.id}`, {
        method: 'DELETE'
      });
    },
    onSuccess: async (_data, income) => {
      toast({
        title: "Income deleted",
        description: "The income has been removed successfully.",
        variant: "default",
      });

      // Show delete animation with the amount
      showAnimation({
        type: 'delete',
        amount: income.amount,
        duration: 2000
      });

      await refreshFinancialData();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: `Failed to delete income: ${error.message}`,
        variant: "destructive",
      });
      
      // Show error animation
      showAnimation({
        type: 'error',
        duration: 2000
      });
    },
  });

  // Process income data for chart
  const getCategoryData = () => {
    if (!incomes) return [];
    
    const categoryMap = new Map<string, number>();
    
    incomes.forEach(income => {
      const existing = categoryMap.get(income.category) || 0;
      categoryMap.set(income.category, existing + income.amount);
    });
    
    return Array.from(categoryMap.entries()).map(([name, value]) => ({
      name,
      value
    }));
  };

  const chartData = getCategoryData();
  const COLORS = ['#4CAF50', '#2196F3', '#FFD700', '#FF9800', '#9C27B0'];

  const handleDeleteConfirm = () => {
    if (deleteIncomeMutation.isPending) return;

    if (deletingIncomeId && incomes) {
      const incomeToDelete = incomes.find(
        income => income.id === deletingIncomeId
      );

      if (incomeToDelete) {
        deleteIncomeMutation.mutate(incomeToDelete);
      }

      setDeletingIncomeId(null);
    }
  };

  const getTotalIncome = () => {
    if (!incomes) return 0;
    return incomes.reduce((sum, income) => sum + income.amount, 0);
  };

  const renderMobileIncomeCards = (
    records: Income[],
    showFrequency = false,
    showNotes = false
  ) => (
    <div className="space-y-3 md:hidden">
      {records.map((income) => (
        <div
          key={income.id}
          className="bg-[#252525] border border-[#353535] rounded-lg p-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h4 className="font-medium text-white break-words">
                {income.name}
              </h4>
  
              <p className="text-sm text-[#999999] mt-1 break-words">
                {income.category}
              </p>
            </div>
  
            <div className="font-mono font-medium text-[#4CAF50] text-base text-right max-w-[50%] break-all">
              {formatCurrency(income.amount)}
            </div>
          </div>
  
          {showNotes && income.notes && (
            <p className="text-sm text-[#CCCCCC] mt-3 break-words">
              {income.notes}
            </p>
          )}
  
          <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-[#383838]">
            <div className="flex items-center gap-2 text-xs text-[#999999] min-w-0">
              <Calendar className="h-4 w-4 shrink-0" />
  
              <span className="capitalize break-words">
                {showFrequency
                  ? income.frequency || "Recurring"
                  : formatDateRelative(income.date)}
              </span>
            </div>
  
            <div className="flex items-center gap-1 shrink-0">
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
                onClick={() => setEditingIncome(income)}
                aria-label="Edit income"
              >
                <Pencil className="h-4 w-4" />
              </Button>
  
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10 text-[#F44336] hover:bg-[#2D2D2D]"
                onClick={() => setDeletingIncomeId(income.id)}
                aria-label="Delete income"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <Header
        title="Income Tracker"
        userId={userId}
        onAdd={() => setShowAddForm(true)}
        addLabel="Add Income"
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
        
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          <Card className="bg-[#1E1E1E] border-[#2D2D2D] col-span-1 lg:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between gap-2 p-3 md:p-6 pb-2 md:pb-2">
              <CardTitle className="text-white text-lg md:text-xl font-semibold">
                Income Overview
              </CardTitle>
            
              <Button
                className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200] shrink-0 h-8 md:h-10 px-2.5 md:px-4 text-xs md:text-sm"
                onClick={() => setShowAddForm(true)}
                aria-label="Add Income"
              >
                <Plus className="h-4 w-4 mr-1 md:mr-2" />
                <span className="md:hidden">Add</span>
                <span className="hidden md:inline">Add Income</span>
              </Button>
            </CardHeader>
            <CardContent className="p-3 md:p-6 pt-0 md:pt-0">
              <Tabs 
                defaultValue="all" 
                className="w-full"
                value={activeTab}
                onValueChange={setActiveTab}
              >
                <TabsList className="bg-[#2D2D2D] text-[#CCCCCC] grid grid-cols-3 w-full md:inline-flex md:w-auto">
                  <TabsTrigger 
                    value="all" 
                    className="data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    All
                  </TabsTrigger>
                  <TabsTrigger 
                    value="monthly" 
                    className="data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    Monthly
                  </TabsTrigger>
                  <TabsTrigger 
                    value="recurring" 
                    className="data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    Recurring
                  </TabsTrigger>
                </TabsList>
                
                <TabsContent value="all" className="mt-4">
                  {isLoading ? (
                    <div className="animate-pulse">
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                    </div>
                ) : incomes && incomes.length > 0 ? (
                  <>
                    {renderMobileIncomeCards(incomes)}           
                    <div className="hidden md:block rounded-md border border-[#2D2D2D]">
                      <Table>
                        <TableHeader className="bg-[#2D2D2D]">
                          <TableRow>
                            <TableHead className="text-[#CCCCCC]">Name</TableHead>
                            <TableHead className="text-[#CCCCCC]">Category</TableHead>
                            <TableHead className="text-[#CCCCCC]">Date</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Amount</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {incomes.map((income) => (
                            <TableRow key={income.id} className="border-b border-[#2D2D2D]">
                              <TableCell className="font-medium text-white">{income.name}</TableCell>
                              <TableCell className="text-[#CCCCCC]">{income.category}</TableCell>
                              <TableCell className="text-[#CCCCCC]">{formatDateRelative(income.date)}</TableCell>
                              <TableCell className="text-right font-mono text-[#4CAF50]">
                                {formatCurrency(income.amount)}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex items-center justify-end space-x-2">
                                  <Button 
                                    variant="ghost" 
                                    size="icon"
                                    className="h-8 w-8 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
                                    onClick={() => setEditingIncome(income)}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button 
                                    variant="ghost" 
                                    size="icon"
                                    className="h-8 w-8 text-[#CCCCCC] hover:text-[#F44336] hover:bg-[#2D2D2D]"
                                    onClick={() => setDeletingIncomeId(income.id)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
              ) : (
                    <div className="text-center py-10 text-[#CCCCCC]">
                      <p className="text-lg mb-2">No income records found</p>
                      <p className="text-sm text-[#999999]">Start adding your income sources to track them</p>
                      <Button 
                        className="mt-4 bg-[#FFD700] text-[#121212] hover:bg-[#E6C200]"
                        onClick={() => setShowAddForm(true)}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Income
                      </Button>
                    </div>
                  )}
                </TabsContent>
                
                <TabsContent value="monthly" className="mt-4">
                  {isLoading ? (
                    <div className="animate-pulse">
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                    </div>
                  ) : incomes && incomes.length > 0 ? (
                    <>
                      {renderMobileIncomeCards(incomes, false, true)}
                    
                      <div className="hidden md:block rounded-md border border-[#2D2D2D]">
                        <Table>
                          <TableHeader className="bg-[#2D2D2D]">
                            <TableRow>
                              <TableHead className="text-[#CCCCCC]">Name</TableHead>
                              <TableHead className="text-[#CCCCCC]">Category</TableHead>
                              <TableHead className="text-[#CCCCCC]">Date</TableHead>
                              <TableHead className="text-right text-[#CCCCCC]">Amount</TableHead>
                              <TableHead className="text-right text-[#CCCCCC]">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                    
                          <TableBody>
                            {incomes.map((income) => (
                              <TableRow
                                key={income.id}
                                className="border-b border-[#2D2D2D]"
                              >
                                <TableCell className="font-medium text-white">
                                  {income.name}
                                  {income.notes && (
                                    <p className="text-xs text-[#999999] mt-1 break-words">
                                      {income.notes}
                                    </p>
                                  )}
                                </TableCell>
                    
                                <TableCell className="text-[#CCCCCC]">
                                  {income.category}
                                </TableCell>
                    
                                <TableCell className="text-[#CCCCCC]">
                                  {formatDateRelative(income.date)}
                                </TableCell>
                    
                                <TableCell className="text-right font-mono text-[#4CAF50]">
                                  {formatCurrency(income.amount)}
                                </TableCell>
                    
                                <TableCell className="text-right">
                                  <div className="flex items-center justify-end space-x-2">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
                                      onClick={() => setEditingIncome(income)}
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                    
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-[#CCCCCC] hover:text-[#F44336] hover:bg-[#2D2D2D]"
                                      onClick={() => setDeletingIncomeId(income.id)}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </>
                  ) : (
                    <div className="text-center py-10 text-[#CCCCCC]">
                      <p className="text-lg mb-2">No income records for this month</p>
                      <p className="text-sm text-[#999999]">Add income transactions to track your finances</p>
                      <Button 
                        className="mt-4 bg-[#FFD700] text-[#121212] hover:bg-[#E6C200]"
                        onClick={() => setShowAddForm(true)}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Income
                      </Button>
                    </div>
                  )}
                </TabsContent>
                
                <TabsContent value="recurring" className="mt-4">
                  {isLoading ? (
                    <div className="animate-pulse">
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                    </div>
                ) : incomes && incomes.filter(i => i.recurring).length > 0 ? (
                  <>
                    {renderMobileIncomeCards(
                      incomes.filter(i => i.recurring),
                      true
                    )}
                
                    <div className="hidden md:block rounded-md border border-[#2D2D2D]">
                      <Table>
                        <TableHeader className="bg-[#2D2D2D]">
                          <TableRow>
                            <TableHead className="text-[#CCCCCC]">Name</TableHead>
                            <TableHead className="text-[#CCCCCC]">Category</TableHead>
                            <TableHead className="text-[#CCCCCC]">Frequency</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Amount</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {incomes.filter(i => i.recurring).map((income) => (
                            <TableRow key={income.id} className="border-b border-[#2D2D2D]">
                              <TableCell className="font-medium text-white">{income.name}</TableCell>
                              <TableCell className="text-[#CCCCCC]">{income.category}</TableCell>
                              <TableCell className="text-[#CCCCCC] capitalize">{income.frequency}</TableCell>
                              <TableCell className="text-right font-mono text-[#4CAF50]">
                                {formatCurrency(income.amount)}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex items-center justify-end space-x-2">
                                  <Button 
                                    variant="ghost" 
                                    size="icon"
                                    className="h-8 w-8 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
                                    onClick={() => setEditingIncome(income)}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button 
                                    variant="ghost" 
                                    size="icon"
                                    className="h-8 w-8 text-[#CCCCCC] hover:text-[#F44336] hover:bg-[#2D2D2D]"
                                    onClick={() => setDeletingIncomeId(income.id)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
              ) : (
                    <div className="text-center py-10 text-[#CCCCCC]">
                      <p className="text-lg mb-2">No recurring income found</p>
                      <p className="text-sm text-[#999999]">Add recurring income for better tracking</p>
                      <Button 
                        className="mt-4 bg-[#FFD700] text-[#121212] hover:bg-[#E6C200]"
                        onClick={() => setShowAddForm(true)}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Recurring Income
                      </Button>
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <Card className="bg-[#1E1E1E] border-[#2D2D2D] min-w-0">
            <CardHeader>
              <CardTitle className="text-white text-xl font-semibold">
                Income Breakdown
              </CardTitle>
            </CardHeader>
          
            <CardContent>
              <div className="flex flex-col">
                {chartData.length > 0 ? (
                  <div className="h-64 relative">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={chartData}
                          cx="50%"
                          cy="50%"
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
                        >
                          {chartData.map((entry, index) => (
                            <Cell
                              key={`cell-${index}`}
                              fill={COLORS[index % COLORS.length]}
                            />
                          ))}
                        </Pie>
          
                        <Tooltip
                          formatter={(value) => {
                            const amount = Number(value);
                            const total = getTotalIncome();
                            const percentage = total > 0
                              ? ((amount / total) * 100).toFixed(1)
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
          
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-[#CCCCCC] text-xs">
                        Total Income
                      </span>
          
                      <span className="text-white text-lg font-mono font-semibold">
                        {formatCurrency(getTotalIncome())}
                      </span>
          
                      <span className="text-[#999999] text-xs mt-1">
                        {chartData.length} {chartData.length === 1 ? "category" : "categories"}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="h-64 flex flex-col items-center justify-center text-[#CCCCCC]">
                    <span className="text-sm">Total Income</span>
                    <span className="text-2xl font-mono text-white mt-1">
                      {formatCurrency(0)}
                    </span>
                    <p className="text-sm mt-2">No data to display</p>
                  </div>
                )}
          
                <div className="mt-4 space-y-3">
                  {chartData.map((category, index) => (
                    <div
                      key={category.name}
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
                            {category.name}
                          </p>
          
                          <p className="text-xs text-[#999999]">
                            {getTotalIncome() > 0
                              ? ((category.value / getTotalIncome()) * 100).toFixed(1)
                              : "0"}%
                          </p>
                        </div>
                      </div>
          
                      <span className="text-sm font-mono text-white text-right max-w-[50%] break-all">
                        {formatCurrency(category.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Add/Edit Income Dialog */}
      <Dialog 
        open={showAddForm || !!editingIncome} 
        onOpenChange={(open) => {
          if (!open) {
            setShowAddForm(false);
            setEditingIncome(null);
          }
        }}
      >
        <DialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-w-md max-h-[90dvh] sm:max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingIncome ? 'Edit Income' : 'Add Income'}</DialogTitle>
            <DialogDescription className="text-[#CCCCCC]">
              {editingIncome 
                ? 'Update the income details below.' 
                : 'Add a new income source to your financial records.'}
            </DialogDescription>
          </DialogHeader>
          
          <TransactionForm 
            userId={userId}
            type="income"
            existingTransaction={editingIncome}
            onSuccess={async () => {
              setShowAddForm(false);
              setEditingIncome(null);

              await refreshFinancialData();
            }}
          />
        </DialogContent>
      </Dialog>
      
      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deletingIncomeId} onOpenChange={(open) => !open && setDeletingIncomeId(null)}>
        <AlertDialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#CCCCCC]">
              This action cannot be undone. This will permanently delete this income record from your account.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-[#2D2D2D] text-white hover:bg-[#3D3D3D] border-[#444]">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction 
              className="bg-[#F44336] text-white hover:bg-red-800"
              onClick={handleDeleteConfirm}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default IncomePage;
