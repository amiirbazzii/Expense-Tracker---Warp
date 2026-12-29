"use client";

import { useI18n } from "@/i18n/useI18n";
import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Loan } from "../types";
import { useSettings } from "@/contexts/SettingsContext";
import {
  Landmark,
  CalendarIcon,
  CreditCard,
  Eye,
  Trash2,
} from "lucide-react";
import { DropdownMenu } from "@/components/DropdownMenu";

interface LoanCardProps {
  loan: Loan & { installmentIndex: number; isInstallmentPaid: boolean };
  onPayInstallment: (loan: Loan & { installmentIndex: number; isInstallmentPaid: boolean }) => void;
  onViewDetails: (loan: Loan & { installmentIndex: number; isInstallmentPaid: boolean }) => void;
  onDelete: (loan: Loan) => void;
}

export function LoanCard({
  loan,
  onPayInstallment,
  onViewDetails,
  onDelete,
}: LoanCardProps) {
  const { digits, formatCurrency, t } = useI18n();
  const { settings } = useSettings();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const progress =
    loan.totalInstallments > 0
      ? (loan.paidInstallments / loan.totalInstallments) * 100
      : 0;
  const remaining = loan.totalInstallments - loan.paidInstallments;

  const formattedTotal = formatCurrency(loan.totalAmount, settings?.currency ?? "USD");

  const formattedInstallment = formatCurrency(loan.installmentAmount, settings?.currency ?? "USD");

  const allPaid = loan.paidInstallments >= loan.totalInstallments;
  const payDisabled =
    allPaid || loan.installmentIndex !== loan.paidInstallments;
  const payEarlierMonths = loan.installmentIndex > loan.paidInstallments;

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

  return (
    <motion.div
      ref={cardRef}
      whileTap={{ scale: 0.98 }}
      onClick={() => setIsMenuOpen((prev) => !prev)}
      // استایل کلی کارت: پس‌زمینه، گوشه‌ها، پدینگ
      className={`relative w-full text-start rounded-xl border border-border-subtle pt-4 transition-all cursor-pointer ${
        isMenuOpen ? "z-30" : "z-0"
      } ${
        loan.isInstallmentPaid
          ? "bg-surface-app active:bg-surface-hover"
          : "bg-surface-raised active:bg-surface-hover shadow-card"
      }`}
    >
      {/* بخش هدر (نام وام و مبلغ قسط) */}
      <div className="flex items-start justify-between px-4">
        <div className="flex items-center gap-1">
          <h3
            className={`text-base font-medium ${
            loan.isInstallmentPaid ? "text-ink-success" : "text-ink-primary"
            }`}
          >
            {loan.name}
          </h3>
          {/* لیبل 'Paid' فقط زمانی نمایش داده می‌شود که قسط پرداخت شده باشد */}
          {loan.isInstallmentPaid && (
            <span className="text-xs font-medium text-ink-success">| {t("Paid")}</span>
          )}
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-base font-medium text-ink-primary">
            {formattedInstallment}
          </span>
          <span className="text-xs font-normal text-ink-tertiary">{t("/mo")}</span>
        </div>
      </div>

      {/* بخش اطلاعات میانی (مبلغ کل و روز پرداخت) */}
      <div className="flex items-center gap-6 px-4 py-2 text-ink-secondary">
        <div className="flex items-center gap-1">
          <Landmark size={16} className=" text-ink-tertiary" />
          <span className="text-sm font-light">{formattedTotal}</span>
        </div>
        <div className="flex items-center gap-1">
          <CalendarIcon size={16} className="text-ink-tertiary" />
          <span className="text-sm font-light">
            {t("Day")} {digits(loan.monthlyPaymentDay)}
          </span>
        </div>
      </div>

      {/* خط جداکننده نازک */}
      <div className="border-t border-border-subtle" />

      {/* بخش اسلایدر اقساط */}
      <div className="flex items-center gap-2  px-4 py-2">
        {/* ایجاد بخش‌های اسلایدر به تعداد کل اقساط */}
        <div className="flex-1 flex gap-0.5">
          {[...Array(loan.totalInstallments)].map((_, index) => (
            <div
              key={index}
              className={`h-1.5 rounded-full ${
                index < loan.paidInstallments ? "bg-sync-synced" : "bg-surface-sunken"
              }`}
              style={{
                // محاسبه عرض هر بخش بر اساس تعداد کل اقساط
                width: `calc(100% / ${loan.totalInstallments})`,
              }}
            />
          ))}
        </div>
        {/* نمایش تعداد اقساط پرداخت شده و کل اقساط */}
        <div dir="ltr" className="text-xs font-medium">
          <span className="text-ink-success">{digits(loan.paidInstallments)}</span>
          <span className="text-ink-tertiary">/{digits(loan.totalInstallments)}</span>
        </div>
      </div>

      <DropdownMenu isOpen={isMenuOpen}>
        <button
          type="button"
          disabled={payDisabled}
          onClick={(e) => {
            e.stopPropagation();
            if (!payDisabled) {
              onPayInstallment(loan);
              setIsMenuOpen(false);
            }
          }}
          className={`flex items-center w-full px-4 py-2 text-sm text-start ${
            payDisabled
              ? "text-ink-disabled bg-surface-sunken cursor-not-allowed"
              : "text-ink-primary hover:bg-surface-hover"
          }`}
        >
          <CreditCard size={14} className="me-2" />
          {allPaid
            ? t("All installments paid")
            : payEarlierMonths
              ? t("Pay earlier months first")
              : loan.isInstallmentPaid
              ? t("This month already paid")
              : t("Pay Installment")}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onViewDetails(loan);
            setIsMenuOpen(false);
          }}
          className="flex items-center w-full px-4 py-2 text-sm text-ink-primary hover:bg-surface-hover text-start"
        >
          <Eye size={14} className="me-2" />
          {t("View Details")}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(loan);
            setIsMenuOpen(false);
          }}
          className="flex items-center w-full px-4 py-2 text-sm text-danger hover:bg-danger-subtle text-start"
        >
          <Trash2 size={14} className="me-2" />
          {t("Delete Loan")}
        </button>
      </DropdownMenu>
    </motion.div>
  );
}
