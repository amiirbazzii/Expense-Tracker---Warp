import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/contexts/SettingsContext";
import { motion, AnimatePresence } from "framer-motion";
import { useState, useRef, useEffect } from "react";
import { ExpenseActionMenu } from "./ExpenseActionMenu";
import { Id } from "../../../../../convex/_generated/dataModel";

export interface Expense {
  _id: Id<"expenses">;
  _creationTime: number;
  title: string;
  amount: number;
  category: string[];
  date: number;
  for?: string;
}

interface ExpenseCardProps {
  expense: Expense;
  onEdit: (expense: Expense) => void;
  onDelete: (expenseId: Id<"expenses">) => void;
}

export function ExpenseCard({ expense, onEdit, onDelete }: ExpenseCardProps) {
  const { formatCurrency, formatDate, t } = useI18n();
  const { settings } = useSettings();
  const amount = formatCurrency(expense.amount, settings?.currency ?? "USD");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (cardRef.current && !cardRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [cardRef]);

  const handleCardClick = () => {
    setIsMenuOpen((prev) => !prev);
  };

  const handleEdit = () => {
    onEdit(expense);
    setIsMenuOpen(false);
  };

  const handleDelete = () => {
    setIsMenuOpen(false);
    onDelete(expense._id);
  };

  return (
    <div className="relative" ref={cardRef}>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-surface-raised rounded-lg shadow-sm p-4 cursor-pointer hover:shadow-md transition-shadow"
        onClick={handleCardClick}
        aria-label={t("Expense: {title} for {amount}", { title: expense.title, amount })}
      >
        <div className="flex justify-between items-start mb-2">
          <div className="flex-1">
            <h3 className="font-medium text-ink-primary">
              {expense.title}
              {expense.for && " " + t("for {person}", { person: expense.for })}
            </h3>
          </div>
          <div className="text-end">
            <span className="text-lg font-bold text-ink-primary">{amount}</span>
          </div>
        </div>
        <div className="flex justify-between items-center text-sm">
          <div className="text-ink-secondary">
            {Array.isArray(expense.category) ? expense.category.join(", ") : expense.category}
          </div>
          <div className="text-ink-tertiary">
            {formatDate(expense.date, settings?.calendar ?? "gregorian")}
          </div>
        </div>
      </motion.div>
      <AnimatePresence>
        {isMenuOpen && <ExpenseActionMenu onEdit={handleEdit} onDelete={handleDelete} />}
      </AnimatePresence>
    </div>
  );
}
