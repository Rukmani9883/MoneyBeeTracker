import { Link } from "wouter";
import { useEffect, useRef, useState } from "react";
interface SummaryCardProps {
  title: string;
  amount: number;
  subtitle?: string;
  icon: React.ReactNode;
  iconColor: string;
  linkTo?: string;
}

const SummaryCard = ({ title, amount, subtitle, icon, iconColor, linkTo }: SummaryCardProps) => {
  const [displayAmount, setDisplayAmount] = useState(0);
  const currentAmount = useRef(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      currentAmount.current = amount;
      setDisplayAmount(amount);
      return;
    }

    const from = currentAmount.current;
    const start = performance.now();
    const duration = 800;
    let frameId: number;

    const animate = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = from + (amount - from) * eased;

      currentAmount.current = value;
      setDisplayAmount(value);

      if (progress < 1) {
        frameId = requestAnimationFrame(animate);
      }
    };

    frameId = requestAnimationFrame(animate);

    return () => cancelAnimationFrame(frameId);
  }, [amount]);

  const formattedAmount = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(displayAmount);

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
