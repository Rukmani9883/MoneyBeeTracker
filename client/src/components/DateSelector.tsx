import { useState } from 'react';
import { 
  Select,
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";

interface DateSelectorProps {
  onDateChange: (month: number, year: number) => void;
  className?: string;
}

const DateSelector = ({ onDateChange, className = '' }: DateSelectorProps) => {
  // Current financial period in Indian Standard Time
  const currentDate = new Date(
    Date.now() + 330 * 60 * 1000
  );

  const currentMonth = currentDate.getUTCMonth();
  const currentYear = currentDate.getUTCFullYear();
  
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  
  // Generate array of months
  const months = [
    { value: 0, label: 'January' },
    { value: 1, label: 'February' },
    { value: 2, label: 'March' },
    { value: 3, label: 'April' },
    { value: 4, label: 'May' },
    { value: 5, label: 'June' },
    { value: 6, label: 'July' },
    { value: 7, label: 'August' },
    { value: 8, label: 'September' },
    { value: 9, label: 'October' },
    { value: 10, label: 'November' },
    { value: 11, label: 'December' }
  ];
  
  // Generate array of years (3 years back and 3 years ahead)
  const years = Array.from({ length: 7 }, (_, i) => currentYear - 3 + i);
  
  // Notify the parent when the user changes the month
  const handleMonthChange = (value: string) => {
    const month = Number(value);

    setSelectedMonth(month);
    onDateChange(month, selectedYear);
  };

  // Notify the parent when the user changes the year
  const handleYearChange = (value: string) => {
    const year = Number(value);

    setSelectedYear(year);
    onDateChange(selectedMonth, year);
  };
  
  return (
    <div className={`flex items-center gap-2 w-full md:w-auto ${className}`}>
      <Select
        value={selectedMonth.toString()}
        onValueChange={handleMonthChange}
      >
        <SelectTrigger className="flex-[3] min-w-0 md:flex-none md:w-[140px] bg-[#292929] md:bg-[#1E1E1E]">
          <SelectValue placeholder="Month" />
        </SelectTrigger>
        <SelectContent>
          {months.map((month) => (
            <SelectItem key={month.value} value={month.value.toString()}>
              {month.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      
      <Select
        value={selectedYear.toString()}
        onValueChange={handleYearChange}
      >
        <SelectTrigger className="flex-[2] min-w-0 md:flex-none md:w-[100px] bg-[#292929] md:bg-[#1E1E1E]">
          <SelectValue placeholder="Year" />
        </SelectTrigger>
        <SelectContent>
          {years.map((year) => (
            <SelectItem key={year} value={year.toString()}>
              {year}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};

export default DateSelector;
