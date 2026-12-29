"use client";

import { useI18n } from "@/i18n/useI18n";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { navigate } from "@/lib/appNavigation";
import {
  Trash2,
  Edit,
  RefreshCw,
} from "lucide-react";
import type { ExpenseDoc } from "@/lib/store";
import { useSettings } from "@/contexts/SettingsContext";
import { ExpenseSummary } from "./ExpenseSummary";
import { DropdownMenu } from "@/components/DropdownMenu";
import { TransactionBalanceMenuRow } from "@/components/cards/TransactionBalanceMenuRow";

interface ExpenseCardProps {
  expense: ExpenseDoc;
  cardName: string;
  onDelete: (id: string) => void;
  onRetry?: (id: string) => void;
  onEdit?: (id: string) => void;
  status?: "pending" | "failed";
  hideTags?: boolean;
}

export function ExpenseCard({
  expense,
  cardName,
  onDelete,
  onRetry,
  onEdit,
  status,
  hideTags,
}: ExpenseCardProps) {
  const { t } = useI18n();
  const { settings } = useSettings();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDelete(expense._id);
  };

  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onEdit) {
      onEdit(expense._id);
    } else {
      navigate(`/expenses/edit?id=${expense._id}`);
    }
  };

  const handleRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onRetry && typeof expense._id === "string") {
      onRetry(expense._id);
    }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (cardRef.current && !cardRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, []);

  const hasTransactionBalance = expense.balanceAfterTransaction !== undefined;
  const transactionActionPadding = hasTransactionBalance
    ? "px-4"
    : "ps-4 pe-7";

  return (
    <motion.div
      ref={cardRef}
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="group relative cursor-pointer rounded-lg bg-surface-raised border border-border-subtle shadow-neumo p-3"
      onClick={() => setIsMenuOpen(!isMenuOpen)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <ExpenseSummary
            expense={expense}
            cardName={cardName}
            currency={settings?.currency ?? "USD"}
            calendar={settings?.calendar ?? "gregorian"}
            status={status}
          />
          {/* Divider: full-bleed horizontally, 8px from info row */}
          {!hideTags && (
            <>
              <div className="mt-2 -mx-4 h-px bg-border-subtle" />
              {/* Tags: 12px below divider */}
              <div className="mt-3 flex flex-wrap gap-2">
                {expense.category.map((cat) => (
                  <span
                    key={cat}
                    className="px-3 py-1 text-[12px] leading-5 font-medium rounded-lg bg-surface-sunken text-ink-secondary"
                  >
                    {cat}
                  </span>
                ))}
                {/* Move 'for' items into tags */}
                {Array.isArray(expense.for) &&
                  expense.for.map((f) => (
                    <span
                      key={`for-${String(f)}`}
                      className="px-3 py-1 text-[12px] leading-5 font-medium rounded-lg bg-surface-sunken text-ink-secondary"
                    >
                      {t("for {person}", { person: String(f) })}
                    </span>
                  ))}
              </div>
            </>
          )}
        </div>
      </div>
      <DropdownMenu isOpen={isMenuOpen} flushRight>
        {status === "failed" && onRetry && (
          <button
            onClick={handleRetry}
            className={`flex items-center w-full ${transactionActionPadding} py-2 text-sm text-ink-link hover:bg-surface-hover text-start`}
          >
            <RefreshCw size={14} className="me-2" />
            {t("Retry Sync")}
          </button>
        )}
        {/* Pending rows stay editable offline; only rejected rows lose Edit. */}
        {status !== "failed" && (
          <button
            onClick={handleEdit}
            className={`flex items-center w-full ${transactionActionPadding} py-2 text-sm text-ink-primary hover:bg-surface-hover text-start`}
          >
            <Edit size={14} className="me-2" />
            {t("Edit")}
          </button>
        )}
        <button
          onClick={handleDelete}
          className={`flex items-center w-full ${transactionActionPadding} py-2 text-sm text-danger-text hover:bg-surface-hover text-start`}
        >
          <Trash2 size={14} className="me-2" />
          {t("Delete")}
        </button>
        <TransactionBalanceMenuRow
          balance={expense.balanceAfterTransaction}
        />
      </DropdownMenu>
    </motion.div>
  );
}
