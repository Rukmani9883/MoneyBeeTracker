import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Bill } from "@shared/schema";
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
import { Plus, Pencil, Trash2, CheckCircle, Calendar, Filter } from "lucide-react";
import BillForm from "@/components/BillForm";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  Legend
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { differenceInDays } from "date-fns";

interface BillsPageProps {
  userId: number;
}

const BillsPage = ({ userId }: BillsPageProps) => {
  const [activeTab, setActiveTab] = useState("upcoming");
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [deletingBillId, setDeletingBillId] = useState<number | null>(null);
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
        queryKey: ["/api/bills"]
      }),
      queryClient.invalidateQueries({
        queryKey: ["/api/bills/upcoming"]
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
  
  // Handle date change from DateSelector
  const handleDateChange = (month: number, year: number) => {
    setSelectedMonth(month);
    setSelectedYear(year);
  };

  // Get all bills with date filtering
  const { data: bills, isLoading } = useQuery<Bill[]>({
    queryKey: ['/api/bills', userId, selectedMonth, selectedYear],
    queryFn: async () => {
      // For JavaScript, months are 0-based (0 = January, 11 = December)
      // But the API expects 1-based months, so we add 1 to selectedMonth
      const jsMonth = selectedMonth + 1;
      const res = await fetch(`/api/bills?userId=${userId}&month=${jsMonth}&year=${selectedYear}`);
      if (!res.ok) throw new Error('Failed to fetch bills');
      return res.json();
    }
  });

  // Get upcoming bills - using authenticated endpoint (no need to pass userId)
  const { data: upcomingBills = [] } = useQuery<Bill[]>({
    queryKey: ['/api/bills/upcoming', userId],
    enabled: !!userId, // Only run query if userId exists
    staleTime: 60000, // 1 minute cache
    retry: 2 // Retry failed requests
  });
  
  // Calculate total upcoming bills amount - filtering for unpaid future bills
  const totalUpcomingAmount = upcomingBills?.reduce((total, bill) => {
    // Calculate if the bill is in the future (not past due)
    const dueDate = new Date(bill.dueDate);
    const now = new Date();
    
    // Only add to total if unpaid and due date is today or in the future
    if (!bill.isPaid && dueDate >= now) {
      return total + bill.amount;
    }
    return total;
  }, 0) || 0;
  
  // Calculate total past due bills amount
  const totalPastDueAmount = bills?.filter(bill => {
    if (bill.isPaid) return false;
    const dueDate = new Date(bill.dueDate);
    return dueDate < new Date();
  }).reduce((total, bill) => total + bill.amount, 0) || 0;

  // Delete bill mutation
  const deleteBillMutation = useMutation({
    mutationFn: async (billId: number) => {
      return apiRequest(
        'DELETE',
        `/api/bills/${billId}`,
        null
      );
    },
    onSuccess: async () => {
      await refreshFinancialData();

      toast({
        title: "Bill deleted",
        description: "The bill record has been removed successfully.",
        variant: "default",
      });

      setDeletingBillId(null);
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: `Failed to delete bill: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  // Mark bill as paid mutation
  const markAsPaidMutation = useMutation({
    mutationFn: async (billId: number) => {
      return apiRequest(
        'POST',
        `/api/bills/${billId}/mark-paid`,
        null
      );
    },
    onSuccess: async () => {
      await refreshFinancialData();

      toast({
        title: "Bill marked as paid",
        description: "The bill has been marked as paid successfully.",
        variant: "default",
      });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: `Failed to mark bill as paid: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  const handleDeleteBill = () => {
    if (deletingBillId) {
      deleteBillMutation.mutate(deletingBillId);
    }
  };

  // Filter bills based on active tab
  const getFilteredBills = () => {
    if (!bills) return [];
    
    if (activeTab === "upcoming") {
      // Make sure we're using the same upcomingBills in both places
      if (upcomingBills && upcomingBills.length > 0) {
        // Filter to only show upcoming (not overdue) bills
        const now = new Date();
        return upcomingBills.filter(bill => {
          const dueDate = new Date(bill.dueDate);
          return !bill.isPaid && dueDate >= now;
        });
      } else {
        // Fallback: Find upcoming bills from the main bills array
        const now = new Date();
        const futureDate = new Date();
        futureDate.setDate(now.getDate() + 30); // 30 days ahead
        
        return bills.filter(bill => {
          const dueDate = new Date(bill.dueDate);
          return !bill.isPaid && dueDate >= now && dueDate <= futureDate;
        });
      }
    } else if (activeTab === "past-due") {
      // Show overdue bills
      const now = new Date();
      return bills.filter(bill => {
        const dueDate = new Date(bill.dueDate);
        return !bill.isPaid && dueDate < now;
      });
    } else if (activeTab === "paid") {
      return bills.filter(bill => bill.isPaid);
    } else {
      return bills;
    }
  };

  const filteredBills = getFilteredBills();

  // No duplicate declaration needed as totalUpcomingAmount is already defined above

  // Data for bar chart (by category)
  const getChartData = () => {
    if (!bills) return [];
    
    const categoryMap = new Map<string, number>();
    
    bills.forEach(bill => {
      const category = bill.category || 'Other';
      const existing = categoryMap.get(category) || 0;
      categoryMap.set(category, existing + bill.amount);
    });
    
    return Array.from(categoryMap.entries()).map(([name, value]) => ({
      name,
      value
    }));
  };

  const chartData = getChartData();
  
  // Colors for the chart
  const COLORS = ['#4CAF50', '#2196F3', '#FFD700', '#FF9800', '#9C27B0', '#F44336'];

  // Get status badge for a bill
  const getBillStatus = (bill: Bill) => {
    if (bill.isPaid) {
      return <Badge className="bg-[#4CAF50]">Paid</Badge>;
    }
    
    const today = new Date();
    const dueDate = new Date(bill.dueDate);
    const daysUntilDue = differenceInDays(dueDate, today);
    
    if (daysUntilDue < 0) {
      return <Badge className="bg-[#F44336]">Overdue</Badge>;
    } else if (daysUntilDue <= 3) {
      return <Badge className="bg-[#FF9800]">Due Soon</Badge>;
    } else {
      return <Badge className="bg-[#2196F3]">Upcoming</Badge>;
    }
  };

  // Get due text for a bill
  const getDueText = (dueDate: string) => {
    const days = differenceInDays(new Date(dueDate), new Date());
    if (days < 0) return 'Overdue';
    if (days === 0) return 'Due today';
    if (days === 1) return 'Due tomorrow';
    return `Due in ${days} days`;
  };

  return (
    <>
      <Header
        title="EMI & Bill Reminder"
        userId={userId}
        onAdd={() => setShowAddForm(true)}
        addLabel="Add Bill"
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
        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <Card className="bg-[#1E1E1E] border-[#2D2D2D]">
            <CardContent className="p-6">
              <div className="flex justify-between items-start mb-3">
                <div className="text-[#CCCCCC] font-medium text-sm">Total Bill Amount</div>
                <div className="text-[#2196F3]">
                  <Calendar className="h-5 w-5" />
                </div>
              </div>
              <div className="font-mono font-medium text-xl text-white">
                {formatCurrency(bills?.reduce((total, bill) => total + (bill.isPaid ? 0 : bill.amount), 0) || 0)}
              </div>
              <div className="mt-2 text-xs flex items-center text-[#CCCCCC]">
                <span>
                  {bills?.filter(bill => !bill.isPaid).length || 0} unpaid bills
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-[#1E1E1E] border-[#2D2D2D]">
            <CardContent className="p-6">
              <div className="flex justify-between items-start mb-3">
                <div className="text-[#CCCCCC] font-medium text-sm">Past Due Bills</div>
                <div className="text-[#F44336]">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                  </svg>
                </div>
              </div>
              <div className="font-mono font-medium text-xl text-white">
                {formatCurrency(totalPastDueAmount)}
              </div>
              <div className="mt-2 text-xs flex items-center text-[#F44336]">
                <span>
                  {bills?.filter(bill => 
                    !bill.isPaid && new Date(bill.dueDate) < new Date()
                  ).length || 0} overdue bills
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-[#1E1E1E] border-[#2D2D2D]">
            <CardContent className="p-6">
              <div className="flex justify-between items-start mb-3">
                <div className="text-[#CCCCCC] font-medium text-sm">Recurring Bills</div>
                <div className="text-[#FFD700]">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"></path>
                  </svg>
                </div>
              </div>
              <div className="font-mono font-medium text-xl text-white">
                {formatCurrency(
                  bills?.filter(bill => bill.recurring)
                    .reduce((sum, bill) => sum + bill.amount, 0) || 0
                )}
              </div>
              <div className="mt-2 text-xs flex items-center text-[#CCCCCC]">
                <span>{bills?.filter(bill => bill.recurring).length || 0} recurring bills</span>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          <Card className="bg-[#1E1E1E] border-[#2D2D2D] col-span-1 lg:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between gap-2 p-3 md:p-6 pb-2 md:pb-2">
              <CardTitle className="text-white text-lg md:text-xl font-semibold">
                EMI & Bills Manager
              </CardTitle>
            
              <Button
                className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200] shrink-0 h-8 md:h-10 px-2.5 md:px-4 text-xs md:text-sm"
                onClick={() => setShowAddForm(true)}
                aria-label="Add Bill"
              >
                <Plus className="h-4 w-4 mr-1 md:mr-2" />
                <span className="md:hidden">Add</span>
                <span className="hidden md:inline">Add Bill</span>
              </Button>
            </CardHeader>
            <CardContent className="p-3 md:p-6 pt-0 md:pt-0">
              <Tabs 
                defaultValue="upcoming" 
                className="w-full"
                value={activeTab}
                onValueChange={setActiveTab}
              >
                <TabsList className="bg-[#2D2D2D] text-[#CCCCCC] grid grid-cols-4 w-full md:inline-flex md:w-auto">
                  <TabsTrigger 
                    value="upcoming" 
                    className="px-1 text-xs md:px-3 md:text-sm data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    Upcoming
                  </TabsTrigger>
                  <TabsTrigger 
                    value="past-due" 
                    className="px-1 text-xs md:px-3 md:text-sm data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    Past Due
                  </TabsTrigger>
                  <TabsTrigger 
                    value="all" 
                    className="px-1 text-xs md:px-3 md:text-sm data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    All Bills
                  </TabsTrigger>
                  <TabsTrigger 
                    value="paid" 
                    className="px-1 text-xs md:px-3 md:text-sm data-[state=active]:bg-[#FFD700] data-[state=active]:text-[#121212]"
                  >
                    Paid
                  </TabsTrigger>
                </TabsList>
                
                <TabsContent value={activeTab} className="mt-4">
                  {isLoading ? (
                    <div className="animate-pulse">
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                      <div className="h-8 bg-[#2D2D2D] rounded w-full mb-4"></div>
                    </div>
                  ) : filteredBills.length > 0 ? (
                    <>
                      {/* Mobile bill cards */}
                      <div className="space-y-3 md:hidden">
                        {filteredBills.map((bill) => (
                          <div
                            key={bill.id}
                            className="bg-[#252525] border border-[#353535] rounded-lg p-3"
                          >
                            {/* Bill name, category and amount */}
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <h4 className="font-medium text-white break-words">
                                  {bill.name}
                                </h4>
                  
                                <p className="text-sm text-[#999999] mt-1 break-words">
                                  {bill.category}
                                </p>
                              </div>
                  
                              <div className="font-mono font-medium text-white text-base text-right max-w-[50%] break-all">
                                {formatCurrency(bill.amount)}
                              </div>
                            </div>
                  
                            {/* Frequency and status */}
                            <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                              <span className="text-xs text-[#999999]">
                                {bill.recurring
                                  ? `Recurring (${bill.frequency})`
                                  : "One-time"}
                              </span>
                  
                              {getBillStatus(bill)}
                            </div>
                  
                            {/* Due date and action buttons */}
                            <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2 border-t border-[#383838]">
                              <div className="flex items-center gap-2 text-xs text-[#999999] min-w-0">
                                <Calendar className="h-4 w-4 shrink-0" />
                  
                                <span>
                                  {bill.isPaid
                                    ? "Paid"
                                    : getDueText(bill.dueDate.toString())}
                                </span>
                              </div>
                  
                              <div className="flex items-center gap-1 shrink-0 ml-auto">
                                {!bill.isPaid && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 px-2 text-xs text-[#4CAF50] border-[#4CAF50] hover:bg-[#4CAF50]/10"
                                    onClick={() => markAsPaidMutation.mutate(bill.id)}
                                  >
                                    <CheckCircle className="h-4 w-4 mr-1" />
                                    Pay
                                  </Button>
                                )}
                  
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-10 w-10 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
                                  onClick={() => setEditingBill(bill)}
                                  aria-label="Edit bill"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                  
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-10 w-10 text-[#F44336] hover:bg-[#2D2D2D]"
                                  onClick={() => setDeletingBillId(bill.id)}
                                  aria-label="Delete bill"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                  
                      {/* Desktop bill table */}
                      <div className="hidden md:block rounded-md border border-[#2D2D2D]">
                        <Table>
                        <TableHeader className="bg-[#2D2D2D]">
                          <TableRow>
                            <TableHead className="text-[#CCCCCC]">Name</TableHead>
                            <TableHead className="text-[#CCCCCC]">Category</TableHead>
                            <TableHead className="text-[#CCCCCC]">Due Date</TableHead>
                            <TableHead className="text-[#CCCCCC]">Status</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Amount</TableHead>
                            <TableHead className="text-right text-[#CCCCCC]">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredBills.map((bill) => (
                            <TableRow key={bill.id} className="border-b border-[#2D2D2D]">
                              <TableCell className="font-medium">
                                <div className="text-white">{bill.name}</div>
                                <div className="text-xs text-[#999999]">
                                  {bill.recurring ? `Recurring (${bill.frequency})` : 'One-time'}
                                </div>
                              </TableCell>
                              <TableCell className="text-[#CCCCCC]">{bill.category}</TableCell>
                              <TableCell className="text-[#CCCCCC]">
                                {bill.isPaid ? 'Paid' : getDueText(bill.dueDate.toString())}
                              </TableCell>
                              <TableCell>{getBillStatus(bill)}</TableCell>
                              <TableCell className="text-right font-mono text-white">
                                {formatCurrency(bill.amount)}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex items-center justify-end space-x-2">
                                  {!bill.isPaid && (
                                    <Button 
                                      variant="outline" 
                                      size="sm"
                                      className="h-8 text-[#4CAF50] border-[#4CAF50] hover:bg-[#4CAF50]/10"
                                      onClick={() => markAsPaidMutation.mutate(bill.id)}
                                    >
                                      <CheckCircle className="h-4 w-4 mr-1" />
                                      Pay
                                    </Button>
                                  )}
                                  <Button 
                                    variant="ghost" 
                                    size="icon"
                                    className="h-8 w-8 text-[#CCCCCC] hover:text-white hover:bg-[#2D2D2D]"
                                    onClick={() => setEditingBill(bill)}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button 
                                    variant="ghost" 
                                    size="icon"
                                    className="h-8 w-8 text-[#CCCCCC] hover:text-[#F44336] hover:bg-[#2D2D2D]"
                                    onClick={() => setDeletingBillId(bill.id)}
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
                      <p className="text-lg mb-2">No {activeTab === 'past-due' ? 'overdue' : activeTab} bills found</p>
                      <p className="text-sm text-[#999999] mb-4">
                        {activeTab === "upcoming" ? "You have no upcoming bills" : 
                         activeTab === "past-due" ? "You have no overdue bills" :
                         activeTab === "paid" ? "No bills have been paid yet" :
                         "Start adding your bills to track them"}
                      </p>
                      <Button 
                        className="bg-[#FFD700] text-[#121212] hover:bg-[#E6C200]"
                        onClick={() => setShowAddForm(true)}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Bill
                      </Button>
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <Card className="bg-[#1E1E1E] border-[#2D2D2D]">
            <CardHeader>
              <CardTitle className="text-white text-xl font-semibold">Bill Categories</CardTitle>
              <CardDescription className="text-[#CCCCCC]">
                Breakdown of bills by category
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    layout="vertical"
                    margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#2D2D2D" horizontal={false} />
                    <XAxis 
                      type="number" 
                      tick={{ fill: '#CCCCCC' }} 
                      tickLine={{ stroke: '#2D2D2D' }}
                      axisLine={{ stroke: '#2D2D2D' }}
                      tickFormatter={(value) => `₹${value}`}
                    />
                    <YAxis 
                      dataKey="name" 
                      type="category" 
                      tick={{ fill: '#CCCCCC' }} 
                      tickLine={{ stroke: '#2D2D2D' }}
                      axisLine={{ stroke: '#2D2D2D' }}
                      width={100}
                    />
                    <Tooltip 
                      formatter={(value) => formatCurrency(value as number)}
                      contentStyle={{ 
                        backgroundColor: '#2D2D2D', 
                        border: '1px solid #444', 
                        borderRadius: '4px',
                        color: '#F5F5F5'
                      }}
                    />
                    <Bar dataKey="value" name="Amount">
                      {chartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-4 space-y-1">
                {chartData.map((category, index) => (
                  <div key={index} className="flex items-center justify-between">
                    <div className="flex items-center">
                      <div 
                        className="w-3 h-3 rounded-full mr-2" 
                        style={{ backgroundColor: COLORS[index % COLORS.length] }}
                      ></div>
                      <span className="text-sm text-[#CCCCCC]">{category.name}</span>
                    </div>
                    <span className="text-sm font-mono text-white">
                      {formatCurrency(category.value)}
                    </span>
                  </div>
                ))}
              </div>

              <Button 
                className="w-full mt-6 bg-[#2D2D2D] hover:bg-[#3D3D3D] text-[#CCCCCC]"
                onClick={() => setShowAddForm(true)}
              >
                <Plus className="h-4 w-4 mr-2" />
                Add New Bill
              </Button>
            </CardContent>
          </Card>
        </div>

        <Card className="bg-[#1E1E1E] border-[#2D2D2D] mb-6">
          <CardHeader>
            <CardTitle className="text-white text-xl font-semibold">Bill Payment Tips</CardTitle>
            <CardDescription className="text-[#CCCCCC]">
              Strategies to manage your bills effectively
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center">
                  <span className="text-[#FFD700]">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 11.08V12a10 10 0 11-5.93-9.14"></path>
                      <polyline points="22 4 12 14.01 9 11.01"></polyline>
                    </svg>
                  </span>
                </div>
                <h3 className="text-white font-medium">Set Up Auto-Pay</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Avoid late fees by setting up automatic payments for your regular monthly bills.
                </p>
              </div>
              
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center">
                  <span className="text-[#FFD700]">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                      <line x1="16" y1="2" x2="16" y2="6"></line>
                      <line x1="8" y1="2" x2="8" y2="6"></line>
                      <line x1="3" y1="10" x2="21" y2="10"></line>
                    </svg>
                  </span>
                </div>
                <h3 className="text-white font-medium">Bill Calendar</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Maintain a dedicated calendar with all your bill due dates to stay organized.
                </p>
              </div>
              
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#2D2D2D] flex items-center justify-center">
                  <span className="text-[#FFD700]">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"></path>
                      <circle cx="12" cy="10" r="3"></circle>
                    </svg>
                  </span>
                </div>
                <h3 className="text-white font-medium">Negotiate Rates</h3>
                <p className="text-[#CCCCCC] text-sm">
                  Regularly call service providers to negotiate better rates and reduce monthly bills.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Add/Edit Bill Dialog */}
      <Dialog 
        open={showAddForm || !!editingBill} 
        onOpenChange={(open) => {
          if (!open) {
            setShowAddForm(false);
            setEditingBill(null);
          }
        }}
      >
        <DialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-w-md max-h-[90dvh] sm:max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingBill ? 'Edit Bill' : 'Add Bill'}</DialogTitle>
            <DialogDescription className="text-[#CCCCCC]">
              {editingBill 
                ? 'Update the bill details below.' 
                : 'Add a new bill or EMI to track.'}
            </DialogDescription>
          </DialogHeader>
          
          <BillForm 
            userId={userId}
            bill={editingBill}
            onSuccess={async () => {
              setShowAddForm(false);
              setEditingBill(null);

              await refreshFinancialData();
            }}
          />
        </DialogContent>
      </Dialog>
      
      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deletingBillId} onOpenChange={(open) => !open && setDeletingBillId(null)}>
        <AlertDialogContent className="bg-[#1E1E1E] border-[#2D2D2D] text-white max-h-[90vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#CCCCCC]">
              This action cannot be undone. This will permanently delete this bill record from your account.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-[#2D2D2D] text-white hover:bg-[#3D3D3D] border-[#444]">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction 
              className="bg-[#F44336] text-white hover:bg-red-800"
              onClick={handleDeleteBill}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default BillsPage;
