import { Link } from "wouter";

interface SummaryCardProps {
  title: string;
  amount: number;
  subtitle?: string;
  icon: React.ReactNode;
  iconColor: string;
  linkTo?: string;
}

const SummaryCard = ({ title, amount, subtitle, icon, iconColor, linkTo }: SummaryCardProps) => {
  const formattedAmount = new Intl.NumberFormat('en-IN', { 
    style: 'currency', 
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount);

  const content = (
    <>
      <div className="flex justify-between items-center md:items-start mb-2 md:mb-3">
        <div className="text-[#CCCCCC] font-medium text-sm">{title}</div>
        <div className={iconColor ? iconColor : ""}>
          {icon}
        </div>
      </div>

      <div className="font-mono font-medium text-xl text-white">
        {formattedAmount}
      </div>

      {subtitle && (
        <div className="text-[#999999] text-xs mt-1">{subtitle}</div>
      )}
    </>
  );

  return linkTo ? (
    <Link href={linkTo}>
      <div className="bg-[#1E1E1E] rounded-xl p-4 shadow-lg cursor-pointer motion-safe:transition-all motion-safe:duration-200 motion-safe:ease-out motion-safe:hover:-translate-y-1 hover:shadow-xl h-auto md:h-32 flex flex-col justify-start md:justify-between">
        {content}
      </div>
    </Link>
  ) : (
    <div className="bg-[#1E1E1E] rounded-xl p-4 shadow-lg h-auto md:h-32 flex flex-col justify-start md:justify-between">
      {content}
    </div>
  );
};

export default SummaryCard;
