import { useState } from "react";
import { useReducedMotion } from "framer-motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Expense } from "@shared/schema";
type ExpenseWithBillPayment = Expense & {
  isBillPayment?: boolean;
  isVaultExpense?: boolean;
};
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
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, PieChart, Pie, Cell } from "recharts";
import TransactionForm from "@/components/TransactionForm";
import DateSelector from "@/components/DateSelector";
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

interface ExpensesPageProps {
  userId: number;
}

const ExpensesPage = ({ userId }: ExpensesPageProps) => {
  const prefersReducedMotion = useReducedMotion();
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [deletingExpenseId, setDeletingExpenseId] = useState<number | null>(null);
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

  const { data: expenses, isLoading } = useQuery<ExpenseWithBillPayment[]>({
    queryKey: ['/api/expenses', userId, selectedMonth, selectedYear, 'with-bills'],
    queryFn: async () => {
      const jsMonth = selectedMonth + 1;
  
      const res = await fetch(
        `/api/expenses?userId=${userId}&month=${jsMonth}&year=${selectedYear}&includeBillPayments=true`
      );
  
      if (!res.ok) throw new Error('Failed to fetch expenses');
  
      return res.json();
    }
  });
  
  const handleDateChange = (month: number, year: number) => {
    setSelectedMonth(month);
    setSelectedYear(year);
  };

  const deleteExpenseMutation = useMutation({
    mutationFn: async (expenseId: number) => {
      return apiRequest(`/api/expenses/${expenseId}`, {
        method: 'DELETE'
      });
    },
    onSuccess: () => {
      toast({
        title: "Expense deleted",
        description: "The expense has been removed successfully.",
        variant: "default",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/expenses'] });
      queryClient.invalidateQueries({ queryKey: ['/api/dashboard/summary'] });
      queryClient.invalidateQueries({ queryKey: ['/api/transactions'] });
      queryClient.invalidateQueries({ queryKey: ['/api/transactions/recent'] });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: `Failed to delete expense: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  // Process expense data for charts
  const getCategoryData = () => {
    if (!expenses) return [];
    
    const categoryMap = new Map<string, number>();
    
    expenses.forEach(expense => {
      const existing = categoryMap.get(expense.category) || 0;
      categoryMap.set(expense.category, existing + expense.amount);
    });
    
    return Array.from(categoryMap.entries()).map(([name, value]) => ({
      name,
      value
    }));
  };

  const chartData = getCategoryData();
  const COLORS = ['#F44336', '#2196F3', '#FF9800', '#9C27B0', '#4CAF50'];

  const handleDeleteConfirm = () => {
    if (deletingExpenseId === null) return;

    const expense = expenses?.find(
      item => item.id === deletingExpenseId
    );

    if (
      !expense ||
      expense.id <= 0 ||
      expense.isBillPayment ||
      expense.isVaultExpense
    ) {
      toast({
        title: "Unable to delete expense",
        description:
          "Only regular expense records can be deleted directly.",
        variant: "destructive",
      });

      setDeletingExpenseId(null);
      return;
    }

    deleteExpenseMutation.mutate(deletingExpenseId);
    setDeletingExpenseId(null);
  };

  const getTotalExpenses = () => {
    if (!expenses) return 0;
    return expenses.reduce((sum, expense) => sum + expense.amount, 0);
  };

  // Data for weekly expenses chart
// Calculate expenses by weekday for the selected month
const weeklyData = [
  { name: 'Mon', amount: 0 },
  { name: 'Tue', amount: 0 },
  { name: 'Wed', amount: 0 },
  { name: 'Thu', amount: 0 },
  { name: 'Fri', amount: 0 },
  { name: 'Sat', amount: 0 },
  { name: 'Sun', amount: 0 },
];

expenses?.forEach((expense) => {
  const date = new Date(expense.date);

  if (Number.isNaN(date.getTime())) return;

  const istDate = new Date(
    date.getTime() + 330 * 60 * 1000
  );

  const day = istDate.getUTCDay();
  const index = (day + 6) % 7;

  weeklyData[index].amount += expense.amount;
});

  return (
    <>
      <Header
        title="Expense Tracker"
        userId={userId}
        onAdd={() => setShowAddForm(true)}
        addLabel="Add Expense"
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
          <Card className="bg-[#1E1E1E] border-[#2D2D2D] col-span-1 lg:col-span-2 min-w-0">
            <CardHeader className="flex flex-row items-center justify-between gap-2 p-3 md:p-6 pb-2 md:pb-2">
              <CardTitle className="text-white text-lg md:text-xl font-semibold">
                Expense Overview
              </CardTitle>
            
              <Button
                className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200] shrink-0 h-8 md:h-10 px-2.5 md:px-4 text-xs md:text-sm"
                onClick={() => setShowAddForm(true)}
                aria-label="Add Expense"
              >
                <Plus className="h-4 w-4 mr-1 md:mr-2" />
                <span className="md:hidden">Add</span>
                <span className="hidden md:inline">Add Expense</span>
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
                    className="px-1 text-xs md:px-3 md:text-sm data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    All
                  </TabsTrigger>
                  <TabsTrigger 
                    value="categories" 
                    className="px-1 text-xs md:px-3 md:text-sm data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    Categories
                  </TabsTrigger>
                 <TabsTrigger 
                   value="weekly" 
                   className="px-1 text-xs md:px-3 md:text-sm data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                   >
                   By Weekday
                 </TabsTrigger>
                </TabsList>
                
                <TabsContent value="all" className="mt-4">
                  {isLoading ? (
                    <div className="animate-pulse">
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                    </div>
                ) : expenses && expenses.length > 0 ? (
                  <>
                    {/* Mobile expense cards */}
                    <div className="space-y-3 md:hidden">
                      {expenses.map((expense) => (
                        <div
                          key={expense.id}
                          className="bg-[#252525] border border-[#353535] rounded-lg p-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <h4
                                className="font-medium text-white truncate"
                                title={expense.name}
                              >
                                {expense.name}
                              </h4>
                
                              <p className="text-sm text-[#999999] mt-1 break-words">
                                {expense.category}
                              </p>
                            </div>
                
                            <div className="font-mono font-medium text-[#F44336] text-base text-right max-w-[50%] break-all">
                              {formatCurrency(expense.amount)}
                            </div>
                          </div>
                
                          <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-[#383838]">
                            <div className="flex items-center gap-2 text-xs text-[#999999] min-w-0">
                              <Calendar className="h-4 w-4 shrink-0" />
                
                              <span>
                                {formatDateRelative(expense.date)}
                              </span>
                            </div>
                
                            {expense.isVaultExpense ? (
                              <span className="text-xs text-[#FFD700] shrink-0">
                                Vault Expense
                              </span>
                            ) : expense.isBillPayment ? (
                              <span className="text-xs text-[#4CAF50] shrink-0">
                                Paid Bill
                              </span>
                            ) : (
                              <div className="flex items-center gap-1 shrink-0">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-10 w-10 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
                                  onClick={() => setEditingExpense(expense)}
                                  aria-label="Edit expense"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-10 w-10 text-[#F44336] hover:bg-[#2D2D2D]"
                                  onClick={() => setDeletingExpenseId(expense.id)}
                                  aria-label="Delete expense"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                
                    {/* Desktop expense table */}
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
                          {expenses.map((expense) => (
                            <TableRow key={expense.id} className="border-b border-[#2D2D2D]">
                              <TableCell className="font-medium text-white max-w-[160px] xl:max-w-[220px] 2xl:max-w-[280px]">
                                <div
                                  className="truncate"
                                  title={expense.name}
                                >
                                  {expense.name}
                                </div>
                              </TableCell>
                              <TableCell className="text-[#CCCCCC]">{expense.category}</TableCell>
                              <TableCell className="text-[#CCCCCC]">{formatDateRelative(expense.date)}</TableCell>
                              <TableCell className="text-right font-mono text-[#F44336]">
                                {formatCurrency(expense.amount)}
                              </TableCell>
                              <TableCell className="text-right">
                                {expense.isVaultExpense ? (
                                  <span className="text-xs text-[#FFD700]">
                                    Vault Expense
                                  </span>
                                ) : expense.isBillPayment ? (
                                  <span className="text-xs text-[#4CAF50]">
                                    Paid Bill
                                  </span>
                                ) : (
                                  <div className="flex items-center justify-end space-x-2">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
                                      onClick={() => setEditingExpense(expense)}
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                              
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-[#CCCCCC] hover:text-[#F44336] hover:bg-[#2D2D2D]"
                                      onClick={() => setDeletingExpenseId(expense.id)}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                  ) : (
                    <div className="text-center py-10 text-[#CCCCCC]">
                      <p className="text-lg mb-2">No expense records found</p>
                      <p className="text-sm text-[#999999]">Start adding your expenses to track them</p>
                      <Button 
                        className="mt-4 bg-[#FFD700] text-[#121212] hover:bg-[#E6C200]"
                        onClick={() => setShowAddForm(true)}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Expense
                      </Button>
                    </div>
                  )}
                </TabsContent>
                
                <TabsContent value="categories" className="mt-4">
                  {isLoading ? (
                    <div className="animate-pulse">
                      <div className="h-60 bg-[#2D2D2D] rounded w-full"></div>
                    </div>
                  ) : chartData.length > 0 ? (
                    <div className="flex flex-col">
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
                                const total = getTotalExpenses();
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
                            Total Expenses
                          </span>
                
                          <span className="text-white text-lg font-mono font-semibold">
                            {formatCurrency(getTotalExpenses())}
                          </span>
                
                          <span className="text-[#999999] text-xs mt-1">
                            {chartData.length} {chartData.length === 1 ? "category" : "categories"}
                          </span>
                        </div>
                      </div>
                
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
                                  {getTotalExpenses() > 0
                                    ? ((category.value / getTotalExpenses()) * 100).toFixed(1)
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
                  ) : (
                    <div className="text-center py-10 text-[#CCCCCC]">
                      <p className="text-lg mb-2">No expense data available</p>
                      <p className="text-sm text-[#999999]">
                        Add expenses to see category breakdown
                      </p>
                    </div>
                  )}
                </TabsContent>
                
                <TabsContent value="weekly" className="mt-4">
                  <div className="h-80">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={weeklyData}
                        margin={{
                          top: 20,
                          right: 30,
                          left: 20,
                          bottom: 5,
                        }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#2D2D2D" />
                        <XAxis 
                          dataKey="name" 
                          tick={{ fill: '#CCCCCC' }} 
                          tickLine={{ stroke: '#2D2D2D' }}
                          axisLine={{ stroke: '#2D2D2D' }}
                        />
                        <YAxis 
                          tick={{ fill: '#CCCCCC' }} 
                          tickLine={{ stroke: '#2D2D2D' }}
                          axisLine={{ stroke: '#2D2D2D' }}
                          tickFormatter={(value) => `₹${value}`}
                        />
                        <Tooltip 
                          formatter={(value) => formatCurrency(value as number)}
                          contentStyle={{ 
                            backgroundColor: '#2D2D2D', 
                            border: '1px solid #444', 
                            borderRadius: '4px',
                            color: '#F5F5F5'
                          }}
                          labelStyle={{ color: '#FFFFFF' }}
                        />
                        <Legend wrapperStyle={{ color: '#CCCCCC' }} />
                        <Bar 
                          dataKey="amount" 
                          name="Expense" 
                          fill="#F44336" 
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={!prefersReducedMotion}
                          animationBegin={0}
                          animationDuration={800}
                          animationEasing="ease-out"
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <Card className="bg-[#1E1E1E] border-[#2D2D2D] min-w-0">
            <CardHeader>
              <CardTitle className="text-white text-xl font-semibold">Expense Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col">
                <div className="text-center mb-4">
                  <h3 className="text-[#CCCCCC] text-sm">Total Expenses</h3>
                  <p className="text-2xl font-mono font-medium text-white">{formatCurrency(getTotalExpenses())}</p>
                </div>
                
                <div className="space-y-4">
                  <div>
                    <h4 className="text-[#CCCCCC] text-sm mb-2">Top Categories</h4>
                    <div className="space-y-3">
                      {chartData.slice(0, 3).map((category, index) => (
                        <div key={index}>
                          <div className="flex justify-between items-center gap-2 text-sm mb-1 min-w-0">
                            <span
                              className="text-white min-w-0 flex-1 truncate"
                              title={category.name}
                            >
                              {category.name}
                            </span>
                          
                            <span className="text-white font-mono text-right shrink-0 max-w-[50%] break-all">
                              {formatCurrency(category.value)}
                            </span>
                          </div>
                          <div className="h-2 bg-[#2D2D2D] rounded-full overflow-hidden">
                            <div 
                              className="h-full rounded-full progress-bar" 
                              style={{ 
                                width: `${(category.value / getTotalExpenses() * 100).toFixed(0)}%`,
                                backgroundColor: COLORS[index % COLORS.length]
                              }}
                            ></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  
                  <div className="pt-4 border-t border-[#2D2D2D]">
                    <h4 className="text-[#CCCCCC] text-sm mb-2">Recent Expenses</h4>
                    {expenses && expenses.length > 0 ? (
                      <div className="space-y-3">
                        {expenses.slice(0, 4).map((expense) => (
                          <div
                            key={expense.id}
                            className="flex justify-between items-center gap-3 min-w-0"
                          >
                            <div className="min-w-0 flex-1">
                              <p
                                className="text-white text-sm truncate"
                                title={expense.name}
                              >
                                {expense.name}
                              </p>
                        
                              <p className="text-[#999999] text-xs">
                                {formatDateRelative(expense.date)}
                              </p>
                            </div>
                        
                            <p className="text-[#F44336] font-mono text-sm text-right shrink-0 max-w-[50%] break-all">
                              {formatCurrency(expense.amount)}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[#999999] text-sm">No recent expenses</p>
                    )}
                  </div>
                  
                  <Button 
                    className="w-full bg-[#2D2D2D] hover:bg-[#3D3D3D] text-[#CCCCCC]"
                    onClick={() => setShowAddForm(true)}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add New Expense
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Add/Edit Expense Dialog */}
      <Dialog 
        open={showAddForm || !!editingExpense} 
        onOpenChange={(open) => {
          if (!open) {
            setShowAddForm(false);
            setEditingExpense(null);
          }
        }}
      >
        <DialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-w-md max-h-[90dvh] sm:max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingExpense ? 'Edit Expense' : 'Add Expense'}</DialogTitle>
            <DialogDescription className="text-[#CCCCCC]">
              {editingExpense 
                ? 'Update the expense details below.' 
                : 'Add a new expense to your financial records.'}
            </DialogDescription>
          </DialogHeader>
          
          <TransactionForm 
            userId={userId}
            type="expense"
            existingTransaction={editingExpense}
            onSuccess={() => {
              setShowAddForm(false);
              setEditingExpense(null);
              queryClient.invalidateQueries({ queryKey: ['/api/expenses'] });
              queryClient.invalidateQueries({ queryKey: ['/api/dashboard/summary'] });
            }}
          />
        </DialogContent>
      </Dialog>
      
      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deletingExpenseId} onOpenChange={(open) => !open && setDeletingExpenseId(null)}>
        <AlertDialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#CCCCCC]">
              This action cannot be undone. This will permanently delete this expense record from your account.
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

export default ExpensesPage;
