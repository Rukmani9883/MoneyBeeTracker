import { useState } from "react";
import { useReducedMotion } from "framer-motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Debt } from "@shared/schema";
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
import { useToast } from "@/hooks/use-toast";
import DateSelector from "@/components/DateSelector";
import { notifyFinancialDataChanged } from "@/lib/eventUtils";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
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
import { Plus, Pencil, Trash2, Filter, Calendar } from "lucide-react";
import DebtForm from "@/components/DebtForm";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip
} from "recharts";

interface DebtPageProps {
  userId: number;
}

const DebtPage = ({ userId }: DebtPageProps) => {
    const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState("you-owe");
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [deletingDebtId, setDeletingDebtId] = useState<number | null>(null);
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

  const refreshFinancialData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["/api/debts"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/debts/owed-by-user"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/debts/owed-to-user"]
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
        queryKey: ["/api/incomes"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/expenses"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/expenses/summary"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/savings"]
      })
    ]);

    notifyFinancialDataChanged();
  };

  // Get "You Owe" debts 
  const { data: youOweData, isLoading: isLoadingYouOwe } = useQuery<{debts: Debt[], total: number}>({
    queryKey: ['/api/debts/owed-by-user', userId, selectedMonth, selectedYear],
    queryFn: async () => {
      // For JavaScript, months are 0-based (0 = January, 11 = December)
      // But the API expects 1-based months, so we add 1 to selectedMonth
      const jsMonth = selectedMonth + 1;
      const res = await fetch(`/api/debts/owed-by-user?userId=${userId}&month=${jsMonth}&year=${selectedYear}`);
      if (!res.ok) throw new Error('Failed to fetch debts you owe');
      return res.json();
    }
  });
  
  // Get "Owed to You" debts
  const { data: owedToYouData, isLoading: isLoadingOwedToYou } = useQuery<{debts: Debt[], total: number}>({
    queryKey: ['/api/debts/owed-to-user', userId, selectedMonth, selectedYear],
    queryFn: async () => {
      // For JavaScript, months are 0-based (0 = January, 11 = December)
      // But the API expects 1-based months, so we add 1 to selectedMonth
      const jsMonth = selectedMonth + 1;
      const res = await fetch(`/api/debts/owed-to-user?userId=${userId}&month=${jsMonth}&year=${selectedYear}`);
      if (!res.ok) throw new Error('Failed to fetch debts owed to you');
      return res.json();
    }
  });
  
  // Combined data for overall debt list
  const { data: allDebts, isLoading } = useQuery<Debt[]>({
    queryKey: ['/api/debts', userId, selectedMonth, selectedYear],
    queryFn: async () => {
      // For JavaScript, months are 0-based (0 = January, 11 = December)
      // But the API expects 1-based months, so we add 1 to selectedMonth
      const jsMonth = selectedMonth + 1;
      const res = await fetch(`/api/debts?userId=${userId}&month=${jsMonth}&year=${selectedYear}`);
      if (!res.ok) throw new Error('Failed to fetch all debts');
      return res.json();
    }
  });
  
  const handleDateChange = (month: number, year: number) => {
    setSelectedMonth(month);
    setSelectedYear(year);
  };

  // Delete debt mutation
  const deleteDebtMutation = useMutation({
    mutationFn: async (debtId: number) => {
      return apiRequest(
        'DELETE',
        `/api/debts/${debtId}`,
        null
      );
    },
    onSuccess: async () => {
      await refreshFinancialData();

      toast({
        title: "Debt deleted",
        description: "The debt record has been removed successfully.",
        variant: "default",
      });

      setDeletingDebtId(null);
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: `Failed to delete debt: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  const handleDeleteDebt = () => {
    if (deletingDebtId) {
      deleteDebtMutation.mutate(deletingDebtId);
    }
  };

  // Extract data from the API responses
  const debtsYouOwe = youOweData?.debts || [];
  const debtsOwedToYou = owedToYouData?.debts || [];
  const totalYouOwe = youOweData?.total || 0;
  const totalOwedToYou = owedToYouData?.total || 0;
  
  // Filter debts based on active tab
  const filteredDebts = activeTab === "you-owe" ? debtsYouOwe : debtsOwedToYou;

  // Data for pie chart (by category)
  const getPieChartDataForYouOwe = () => {
    if (!debtsYouOwe || debtsYouOwe.length === 0) return [];
    
    const categoryMap = new Map<string, number>();
    
    debtsYouOwe.forEach(debt => {
      const category = debt.category || 'Other';
      const existing = categoryMap.get(category) || 0;
      categoryMap.set(category, existing + debt.remainingAmount);
    });
    
    return Array.from(categoryMap.entries()).map(([name, value]) => ({
      name,
      value
    }));
  };
  
  const getPieChartDataForOwedToYou = () => {
    if (!debtsOwedToYou || debtsOwedToYou.length === 0) return [];
    
    const categoryMap = new Map<string, number>();
    
    debtsOwedToYou.forEach(debt => {
      const category = debt.category || 'Other';
      const existing = categoryMap.get(category) || 0;
      categoryMap.set(category, existing + debt.remainingAmount);
    });
    
    return Array.from(categoryMap.entries()).map(([name, value]) => ({
      name,
      value
    }));
  };

  const youOweChartData = getPieChartDataForYouOwe();
  const owedToYouChartData = getPieChartDataForOwedToYou();
  
  // Colors for the pie chart
  const COLORS = ['#F44336', '#2196F3', '#FFD700', '#FF9800', '#9C27B0', '#4CAF50'];
  const GREEN_COLORS = ['#4CAF50', '#8BC34A', '#009688', '#2E7D32', '#00695C', '#388E3C'];

  const renderDebtDonut = (
  data: { name: string; value: number }[],
  total: number,
  colors: string[],
  centreLabel: string
) => (
  <div className="flex flex-col min-w-0">
    <div className="h-64 relative">
      {total > 0 && data.some(item => item.value > 0) ? (
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius="58%"
              outerRadius="82%"
              dataKey="value"
              nameKey="name"
              startAngle={90}
              endAngle={-270}
              paddingAngle={
                data.filter(item => item.value > 0).length > 1
                  ? 3
                  : 0
              }
              stroke="none"
              cornerRadius={5}
              isAnimationActive={!prefersReducedMotion}
            >
              {data.map((entry, index) => (
                <Cell
                  key={`cell-${index}`}
                  fill={colors[index % colors.length]}
                />
              ))}
            </Pie>

            <Tooltip
              formatter={(value) => {
                const amount = Number(value);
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
          {centreLabel}
        </span>

        <span className="text-white text-lg font-mono font-semibold">
          {formatCurrency(total)}
        </span>

        <span className="text-[#999999] text-xs mt-1">
          {data.length} {data.length === 1 ? "category" : "categories"}
        </span>
      </div>
    </div>

    <div className="mt-4 space-y-3">
      {data.map((category, index) => (
        <div
          key={category.name}
          className="flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="w-3 h-3 rounded-full shrink-0"
              style={{
                backgroundColor: colors[index % colors.length]
              }}
            />

            <div className="min-w-0">
              <p className="text-sm text-[#CCCCCC] break-words">
                {category.name}
              </p>

              <p className="text-xs text-[#999999]">
                {total > 0
                  ? ((category.value / total) * 100).toFixed(1)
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
);

  const renderMobileDebtCards = (
  records: Debt[],
  isOwedByUser: boolean
) => (
  <div className="space-y-3 md:hidden">
    {records.map((debt) => (
      <div
        key={debt.id}
        className="bg-[#252525] border border-[#353535] rounded-lg p-3"
      >
        {/* Debt name, category and remaining amount */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h4 className="font-medium text-white break-words">
              {debt.name}
            </h4>

            <p className="text-sm text-[#999999] mt-1 break-words">
              {debt.category || (isOwedByUser ? "Other" : "Personal Loan")}
            </p>
          </div>

          <div className="text-right max-w-[50%]">
            <p className="text-xs text-[#999999] mb-1">
              Remaining
            </p>

            <div
              className={`font-mono font-medium text-base break-all ${
                isOwedByUser ? "text-[#F44336]" : "text-[#4CAF50]"
              }`}
            >
              {formatCurrency(debt.remainingAmount)}
            </div>
          </div>
        </div>

        {/* Monthly payment */}
        <div className="flex items-center justify-between gap-2 mt-3">
          <span className="text-sm text-[#999999]">
            Monthly Payment
          </span>

          <span className="font-mono text-sm text-[#CCCCCC] text-right break-all">
            {debt.monthlyPayment
              ? formatCurrency(debt.monthlyPayment)
              : "N/A"}
          </span>
        </div>

        {/* Due date and action buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2 border-t border-[#383838]">
          <div className="flex items-center gap-2 text-xs text-[#999999] min-w-0">
            {debt.dueDate && (
              <>
                <Calendar className="h-4 w-4 shrink-0" />
                <span>
                  Due: {formatDateRelative(debt.dueDate)}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 ml-auto">
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
              onClick={() => setEditingDebt(debt)}
              aria-label="Edit debt"
            >
              <Pencil className="h-4 w-4" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 text-[#F44336] hover:bg-[#2D2D2D]"
              onClick={() => setDeletingDebtId(debt.id)}
              aria-label="Delete debt"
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
        title="Debt Manager"
        userId={userId}
        onAdd={() => setShowAddForm(true)}
        addLabel="Add Debt"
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
        
        {/* Two-Panel Layout: Debts You Owe and Debts Owed to You */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* LEFT PANEL: Debts You Owe */}
          <Card className="bg-[#1E1E1E] border-[#2D2D2D] shadow-md h-full">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg text-white flex items-center justify-between">
                <span>Total You Owe</span>
                <div className="text-[#F44336]">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 11-5.93-9.14"></path>
                    <path d="M22 4L12 14.01l-3-3"></path>
                  </svg>
                </div>
              </CardTitle>
              <CardDescription className="text-[#999999]">
                Money you need to pay others
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4">
              <div className="mb-4">
                {renderDebtDonut(
                  youOweChartData,
                  totalYouOwe,
                  COLORS,
                  "Outstanding"
                )}
              </div>
              
              <div className="mt-2 flex items-center justify-between text-[#CCCCCC]">
                <span>Total {debtsYouOwe.length} loans</span>
                <Button 
                  variant="outline"
                  size="sm"
                  className="text-[#FFD700] border-[#FFD700] hover:bg-[#2D2D2D] hover:text-[#FFD700]"
                  onClick={() => {
                    setShowAddForm(true);
                    setActiveTab("you-owe");
                  }}
                >
                  <Plus className="h-3 w-3 mr-1" />
                  Add Debt
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* RIGHT PANEL: Debts Owed to You */}
          <Card className="bg-[#1E1E1E] border-[#2D2D2D] shadow-md h-full">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg text-white flex items-center justify-between">
                <span>Total Owed to You</span>
                <div className="text-[#4CAF50]">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"></path>
                    <polyline points="17 8 12 3 7 8"></polyline>
                    <line x1="12" y1="3" x2="12" y2="15"></line>
                  </svg>
                </div>
              </CardTitle>
              <CardDescription className="text-[#999999]">
                Money others need to pay you
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4">
              <div className="mb-4">
                {renderDebtDonut(
                  owedToYouChartData,
                  totalOwedToYou,
                  GREEN_COLORS,
                  "Receivable"
                )}
              </div>
              
              <div className="mt-2 flex items-center justify-between text-[#CCCCCC]">
                <span>From {debtsOwedToYou.length} borrowers</span>
                <Button 
                  variant="outline"
                  size="sm"
                  className="text-[#FFD700] border-[#FFD700] hover:bg-[#2D2D2D] hover:text-[#FFD700]"
                  onClick={() => {
                    setShowAddForm(true);
                    setActiveTab("owed-to-you");
                  }}
                >
                  <Plus className="h-3 w-3 mr-1" />
                  Add Debt
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          <Card className="bg-[#1E1E1E] border-[#2D2D2D] col-span-1 lg:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between gap-2 p-3 md:p-6 pb-2 md:pb-2">
              <CardTitle className="text-white text-lg md:text-xl font-semibold">
                Debt Manager
              </CardTitle>
            
              <Button
                className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200] shrink-0 h-8 md:h-10 px-2.5 md:px-4 text-xs md:text-sm"
                onClick={() => setShowAddForm(true)}
                aria-label="Add Debt"
              >
                <Plus className="h-4 w-4 mr-1 md:mr-2" />
                <span className="md:hidden">Add</span>
                <span className="hidden md:inline">Add Debt</span>
              </Button>
            </CardHeader>
            <CardContent className="p-3 md:p-6 pt-0 md:pt-0">
              <Tabs 
                defaultValue="you-owe" 
                className="w-full"
                value={activeTab}
                onValueChange={setActiveTab}
              >
                <TabsList className="bg-[#2D2D2D] text-[#CCCCCC] grid grid-cols-2 w-full md:inline-flex md:w-auto">
                  <TabsTrigger 
                    value="you-owe" 
                    className="px-1 text-xs md:px-3 md:text-sm data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    Debts I Owe
                  </TabsTrigger>
                  <TabsTrigger 
                    value="owed-to-you" 
                    className="px-1 text-xs md:px-3 md:text-sm data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    Debts Owed to You
                  </TabsTrigger>
                </TabsList>
                
                <TabsContent value="you-owe" className="mt-4">
                  {isLoadingYouOwe ? (
                    <div className="animate-pulse">
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                    </div>
                ) : filteredDebts.length > 0 ? (
                  <>
                    {renderMobileDebtCards(filteredDebts, true)}
                
                    <div className="hidden md:block rounded-md border border-[#2D2D2D]">
                      <Table>
                        <TableHeader className="bg-[#2D2D2D]">
                          <TableRow>
                            <TableHead className="text-[#CCCCCC]">Name</TableHead>
                            <TableHead className="text-[#CCCCCC]">Category</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Monthly Payment</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Remaining</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredDebts.map((debt) => (
                            <TableRow key={debt.id} className="border-b border-[#2D2D2D]">
                              <TableCell className="font-medium">
                                <div className="text-white">{debt.name}</div>
                                {debt.dueDate && (
                                  <div className="text-xs text-[#999999]">Due: {formatDateRelative(debt.dueDate)}</div>
                                )}
                              </TableCell>
                              <TableCell className="text-[#CCCCCC]">{debt.category || "Other"}</TableCell>
                              <TableCell className="text-right font-mono text-[#CCCCCC]">
                                {debt.monthlyPayment ? formatCurrency(debt.monthlyPayment) : "N/A"}
                              </TableCell>
                              <TableCell className="text-right font-mono text-[#F44336]">
                                {formatCurrency(debt.remainingAmount)}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex items-center justify-end space-x-2">
                                  <Button 
                                    variant="ghost" 
                                    size="icon"
                                    className="h-8 w-8 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
                                    onClick={() => setEditingDebt(debt)}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button 
                                    variant="ghost" 
                                    size="icon"
                                    className="h-8 w-8 text-[#CCCCCC] hover:text-[#F44336] hover:bg-[#2D2D2D]"
                                    onClick={() => setDeletingDebtId(debt.id)}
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
                      <p className="text-lg mb-2">No debts found that I owe</p>
                      <p className="text-sm text-[#999999] mb-4">Start adding your debts to track them</p>
                      <Button 
                        className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200]"
                        onClick={() => setShowAddForm(true)}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Debt
                      </Button>
                    </div>
                  )}
                </TabsContent>
                
                <TabsContent value="owed-to-you" className="mt-4">
                  {isLoadingOwedToYou ? (
                    <div className="animate-pulse">
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                    </div>
                ) : filteredDebts.length > 0 ? (
                  <>
                    {renderMobileDebtCards(filteredDebts, false)}
                
                    <div className="hidden md:block rounded-md border border-[#2D2D2D]">
                      <Table>
                        <TableHeader className="bg-[#2D2D2D]">
                          <TableRow>
                            <TableHead className="text-[#CCCCCC]">Borrower</TableHead>
                            <TableHead className="text-[#CCCCCC]">Category</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Monthly Payment</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Remaining</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredDebts.map((debt) => (
                            <TableRow key={debt.id} className="border-b border-[#2D2D2D]">
                              <TableCell className="font-medium">
                                <div className="text-white">{debt.name}</div>
                                {debt.dueDate && (
                                  <div className="text-xs text-[#999999]">Due: {formatDateRelative(debt.dueDate)}</div>
                                )}
                              </TableCell>
                              <TableCell className="text-[#CCCCCC]">{debt.category || "Personal Loan"}</TableCell>
                              <TableCell className="text-right font-mono text-[#CCCCCC]">
                                {debt.monthlyPayment ? formatCurrency(debt.monthlyPayment) : "N/A"}
                              </TableCell>
                              <TableCell className="text-right font-mono text-[#4CAF50]">
                                {formatCurrency(debt.remainingAmount)}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex items-center justify-end space-x-2">
                                  <Button 
                                    variant="ghost" 
                                    size="icon"
                                    className="h-8 w-8 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
                                    onClick={() => setEditingDebt(debt)}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button 
                                    variant="ghost" 
                                    size="icon"
                                    className="h-8 w-8 text-[#CCCCCC] hover:text-[#F44336] hover:bg-[#2D2D2D]"
                                    onClick={() => setDeletingDebtId(debt.id)}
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
                      <p className="text-lg mb-2">No debts owed to you</p>
                      <p className="text-sm text-[#999999] mb-4">Start tracking money others owe you</p>
                      <Button 
                        className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200]"
                        onClick={() => setShowAddForm(true)}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add New Debt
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
                Debt Breakdown
              </CardTitle>
          
              <CardDescription className="text-[#CCCCCC]">
                {activeTab === "you-owe"
                  ? "Categorization of my debts"
                  : "Breakdown of money owed to me"}
              </CardDescription>
            </CardHeader>
          
            <CardContent>
              <div className="flex flex-col">
                {renderDebtDonut(
                  activeTab === "you-owe"
                    ? youOweChartData
                    : owedToYouChartData,
                  activeTab === "you-owe"
                    ? totalYouOwe
                    : totalOwedToYou,
                  COLORS,
                  activeTab === "you-owe"
                    ? "Outstanding"
                    : "Receivable"
                )}
          
                <Button
                  className="w-full mt-6 bg-[#2D2D2D] hover:bg-[#3D3D3D] text-[#CCCCCC]"
                  onClick={() => setShowAddForm(true)}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add New Debt
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="bg-[#1E1E1E] border-[#2D2D2D] mb-6">
          <CardHeader>
            <CardTitle className="text-white text-xl font-semibold">Debt Management Tips</CardTitle>
            <CardDescription className="text-[#CCCCCC]">
              Strategies to manage and reduce debt effectively
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center text-[#FFD700]">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="16"></line>
                    <line x1="8" y1="12" x2="16" y2="12"></line>
                  </svg>
                </div>
                <h3 className="text-white font-medium">Debt Snowball Method</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Pay minimum payments on all debts and put extra money towards the smallest debt for quick wins.
                </p>
              </div>
              
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center text-[#FFD700]">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 8h1a4 4 0 010 8h-1"></path>
                    <path d="M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8z"></path>
                    <line x1="6" y1="1" x2="6" y2="4"></line>
                    <line x1="10" y1="1" x2="10" y2="4"></line>
                    <line x1="14" y1="1" x2="14" y2="4"></line>
                  </svg>
                </div>
                <h3 className="text-white font-medium">Debt Avalanche Method</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Focus on paying off high-interest debts first to save money on interest payments in the long run.
                </p>
              </div>
              
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center text-[#FFD700]">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                    <line x1="16" y1="2" x2="16" y2="6"></line>
                    <line x1="8" y1="2" x2="8" y2="6"></line>
                    <line x1="3" y1="10" x2="21" y2="10"></line>
                  </svg>
                </div>
                <h3 className="text-white font-medium">Debt Consolidation</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Combine multiple debts into a single loan with a lower interest rate to simplify payments.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Add/Edit Debt Dialog */}
      <Dialog 
        open={showAddForm || !!editingDebt} 
        onOpenChange={(open) => {
          if (!open) {
            setShowAddForm(false);
            setEditingDebt(null);
          }
        }}
      >
        <DialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-w-md max-h-[90dvh] sm:max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingDebt ? 'Edit Debt' : 'Add Debt'}</DialogTitle>
            <DialogDescription className="text-[#CCCCCC]">
              {editingDebt 
                ? 'Update the debt details below.' 
                : 'Add a new debt record to your tracker.'}
            </DialogDescription>
          </DialogHeader>
          
          <DebtForm 
            userId={userId}
            debt={editingDebt}
            debtType={activeTab === "you-owe" ? "owned" : "owed"}
            onSuccess={async () => {
              setShowAddForm(false);
              setEditingDebt(null);

              await refreshFinancialData();
            }}
          />
        </DialogContent>
      </Dialog>
      
      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deletingDebtId} onOpenChange={(open) => !open && setDeletingDebtId(null)}>
        <AlertDialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#CCCCCC]">
              This action cannot be undone. This will permanently delete this debt record from your account.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-[#2D2D2D] text-white hover:bg-[#3D3D3D] border-[#444]">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction 
              className="bg-[#F44336] text-white hover:bg-red-800"
              onClick={handleDeleteDebt}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default DebtPage;
