"use client";

import { parseDigits } from "@/lib/formatters";
import { useI18n } from "@/i18n/useI18n";
import React, { useState, useEffect } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { CurrencyInput } from "@/components/CurrencyInput";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import InputContainer from "@/components/InputContainer";
import { Type, Hash, Calendar } from "lucide-react";
import { Loan } from "../types";
import { deriveStart, type LoanCalendar } from "../schedule";
import { useSettings } from "@/contexts/SettingsContext";

interface LoanFormData {
  name: string;
  totalAmount: string;
  totalInstallments: string;
  paidInstallments: string;
  installmentAmount: string;
  monthlyPaymentDay: string;
  startMonth: string;
  startYear: string;
}

interface LoanFormProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    totalAmount: number;
    totalInstallments: number;
    paidInstallments: number;
    installmentAmount: number;
    monthlyPaymentDay: number;
    startMonth: number;
    startYear: number;
    calendar: LoanCalendar;
  }) => Promise<void>;
  editingLoan?: Loan | null;
}

const emptyForm: LoanFormData = {
  name: "",
  totalAmount: "",
  totalInstallments: "",
  paidInstallments: "",
  installmentAmount: "",
  monthlyPaymentDay: "",
  startMonth: "",
  startYear: "",
};

export function LoanForm({ open, onClose, onSubmit, editingLoan }: LoanFormProps) {
  const { digits, errorText, t } = useI18n();
  const { settings } = useSettings();
  const loanCalendar: LoanCalendar = editingLoan?.calendar ?? settings?.calendar ?? "gregorian";
  const [form, setForm] = useState<LoanFormData>(emptyForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Native number inputs discard Persian digits in some browsers. Keep the
  // form model in ASCII and validate ranges when submitting.
  const integerField = (
    field: "totalInstallments" | "paidInstallments" | "monthlyPaymentDay" | "startMonth" | "startYear",
  ) => ({
    type: "text",
    inputMode: "numeric" as const,
    value: digits(form[field]),
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseDigits(event.target.value);
      if (/^\d*$/.test(value)) setForm({ ...form, [field]: value });
    },
  });

  // Populate form when editing
  useEffect(() => {
    if (editingLoan) {
      setForm({
        name: editingLoan.name,
        totalAmount: String(editingLoan.totalAmount),
        totalInstallments: String(editingLoan.totalInstallments),
        paidInstallments: String(editingLoan.paidInstallments),
        installmentAmount: String(editingLoan.installmentAmount),
        monthlyPaymentDay: String(editingLoan.monthlyPaymentDay),
        startMonth: String(editingLoan.startMonth),
        startYear: String(editingLoan.startYear),
      });
    } else {
      setForm(emptyForm);
    }
    setError(null);
  }, [editingLoan, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const name = form.name.trim();
    const totalAmount = parseFloat(form.totalAmount);
    const totalInstallments = parseInt(form.totalInstallments, 10);
    const paidInstallments = parseInt(form.paidInstallments || "0", 10);
    const installmentAmount = parseFloat(form.installmentAmount);
    const monthlyPaymentDay = parseInt(form.monthlyPaymentDay, 10);

    // Validation
    if (!name) {
      setError(t("Please enter a loan name."));
      return;
    }
    if (isNaN(totalAmount) || totalAmount <= 0) {
      setError(t("Please enter a valid total amount."));
      return;
    }
    if (isNaN(totalInstallments) || totalInstallments < 1) {
      setError(t("Please enter at least 1 installment."));
      return;
    }
    if (
      isNaN(paidInstallments) ||
      paidInstallments < 0 ||
      paidInstallments > totalInstallments ||
      (!editingLoan && paidInstallments >= totalInstallments)
    ) {
      setError(
        editingLoan
          ? t("Paid installments must be between 0 and total.")
          : t("Paid installments must be between 0 and total - 1."),
      );
      return;
    }
    if (isNaN(installmentAmount) || installmentAmount <= 0) {
      setError(t("Please enter a valid installment amount."));
      return;
    }
    if (isNaN(monthlyPaymentDay) || monthlyPaymentDay < 1 || monthlyPaymentDay > 31) {
      setError(t("Payment day must be between 1 and 31."));
      return;
    }

    const calendar = loanCalendar;
    let startMonth: number;
    let startYear: number;

    if (editingLoan) {
      startMonth = parseInt(form.startMonth, 10);
      startYear = parseInt(form.startYear, 10);
      if (isNaN(startMonth) || startMonth < 1 || startMonth > 12) {
        setError(t("Start month must be between 1 and 12."));
        return;
      }
      if (isNaN(startYear)) {
        setError(t("Please enter a valid start year."));
        return;
      }
    } else {
      ({ startMonth, startYear } = deriveStart(new Date(), paidInstallments, calendar));
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        name,
        totalAmount,
        totalInstallments,
        paidInstallments,
        installmentAmount,
        monthlyPaymentDay,
        startMonth,
        startYear,
        calendar,
      });
      setForm(emptyForm);
      onClose();
    } catch (err) {
      setError(errorText(err instanceof Error ? err.message : undefined, t("Failed to save loan.")));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={editingLoan ? t("Edit Loan") : t("Add New Loan")}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="text-sm text-danger bg-danger-subtle border border-danger-subtle rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <Input
          type="text"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder={t("Loan name")}
          icon={Type}
          required
        />

        <CurrencyInput
          value={form.totalAmount}
          onChangeValue={(val) => setForm({ ...form, totalAmount: val })}
          placeholder={t("Total loan amount")}
          required
        />

        <div className="grid grid-cols-2 items-end gap-3">
          <label className="min-w-0">
            <span className="mb-1.5 block text-sm text-ink-secondary">{t("Total installments")}</span>
            <Input {...integerField("totalInstallments")} icon={Hash} required />
          </label>
          <label className="min-w-0">
            <span className="mb-1.5 block text-sm text-ink-secondary">{t("Already paid")}</span>
            <Input {...integerField("paidInstallments")} placeholder={digits(0)} icon={Hash} />
          </label>
        </div>

        <CurrencyInput
          value={form.installmentAmount}
          onChangeValue={(val) => setForm({ ...form, installmentAmount: val })}
          placeholder={t("Installment amount")}
          required
        />

        <InputContainer leftIcon={Calendar}>
          <input
            {...integerField("monthlyPaymentDay")}
            className="w-full bg-transparent outline-none text-ink-primary placeholder:text-ink-tertiary"
            placeholder={t("Monthly payment day (1-31)")}
            required
          />
        </InputContainer>

        {editingLoan && (
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-ink-secondary">
              {t("Start month (1-12) — {calendar}", { calendar: t(loanCalendar) })}
              <Input
                {...integerField("startMonth")}
                placeholder={digits("1-12")}
                aria-label={t("Start month (1-12) — {calendar}", { calendar: t(loanCalendar) })}
                icon={Calendar}
                required
              />
            </label>
            <label className="text-xs text-ink-secondary">
              {t("Start year — {calendar}", { calendar: t(loanCalendar) })}
              <Input
                {...integerField("startYear")}
                placeholder={t("Year")}
                aria-label={t("Start year — {calendar}", { calendar: t(loanCalendar) })}
                icon={Hash}
                required
              />
            </label>
          </div>
        )}

        <Button
          type="submit"
          className="w-full"
          disabled={
            isSubmitting ||
            !form.name ||
            !form.totalAmount ||
            !form.totalInstallments ||
            !form.installmentAmount ||
            !form.monthlyPaymentDay
          }
          loading={isSubmitting}
        >
          {editingLoan ? t("Save Changes") : t("Add Loan")}
        </Button>
      </form>
    </BottomSheet>
  );
}
