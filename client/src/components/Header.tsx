import { useState } from "react";
import { format } from "date-fns";
import AddTransactionModal from "./AddTransactionModal";

interface HeaderProps {
  title: string;
  userId: number;
  onAdd?: () => void;
  addLabel?: string;
}

const Header = ({
  title,
  userId,
  onAdd,
  addLabel = "Add Transaction"
}: HeaderProps) => {
  const [showModal, setShowModal] = useState(false);
  const currentDate = new Date();
  const monthYear = format(currentDate, "MMMM yyyy");

  return (
    <>
      <header className="bg-[#1E1E1E] md:sticky md:top-0 z-10 border-b border-[#2D2D2D]">
        <div className="flex items-center justify-between gap-3 p-4">

          {/* Page title and date */}
          <div className="flex flex-col md:flex-row md:items-center min-w-0">
            <h2 className="text-2xl md:text-xl font-semibold text-white">
              {title}
            </h2>

            <span className="mt-1 text-[#999999] text-xs md:mt-0 md:ml-4 md:bg-[#2D2D2D] md:text-[#CCCCCC] md:px-2 md:py-1 md:rounded">
              {monthYear}
            </span>
          </div>

          {/* Header actions */}
          <div className="flex items-center space-x-4 shrink-0">

            {/* Desktop notification button */}
            <button
              type="button"
              aria-label="Notifications"
              className="hidden md:flex bg-[#2D2D2D] hover:bg-[#1E1E1E] text-[#CCCCCC] p-2 rounded-lg transition-colors"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                <path d="M13.73 21a2 2 0 01-3.46 0"></path>
              </svg>
            </button>

            {/* Add Transaction button */}
            <button
              type="button"
              aria-label={addLabel}
              className="bg-[#FFD700] hover:bg-yellow-600 text-[#121212] font-medium px-3 md:px-4 py-2 rounded-lg transition-colors flex items-center whitespace-nowrap"
              onClick={() => {
                if (onAdd) {
                  onAdd();
                } else {
                  setShowModal(true);
                }
              }}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5 mr-1"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>

              <span className="md:hidden">Add</span>
              <span className="hidden md:inline">{addLabel}</span>
            </button>

          </div>
        </div>
      </header>

      {showModal && (
        <AddTransactionModal
          isOpen={showModal}
          onClose={() => setShowModal(false)}
          userId={userId}
        />
      )}
    </>
  );
};

export default Header;
