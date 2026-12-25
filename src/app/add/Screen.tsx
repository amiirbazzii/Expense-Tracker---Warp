"use client";

import { useState, useEffect, useMemo, Suspense, useCallback } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { BottomNav } from "@/components/BottomNav";
import AppHeader from "@/components/AppHeader";
import { SmartSelectInput } from "@/components/SmartSelectInput";
import { Tabs } from "@/components/Tabs";
import {
  Receipt,
  Tag,
  User,
  TrendingUp,
  Type,
  Settings2,
} from "lucide-react";
import { format } from "date-fns";
import { useSearchParams } from "next/navigation";
import { useTimeFramedData } from "@/hooks/useTimeFramedData";
import { DateFilterHeader } from "@/components/DateFilterHeader";
import { Id } from "../../../convex/_generated/dataModel";
import { ExpenseCard } from "@/components/cards/ExpenseCard";
import { IncomeCard } from "@/components/cards/IncomeCard";
import { EditExpenseSheet } from "@/components/EditExpenseSheet";
import { EditIncomeSheet } from "@/components/EditIncomeSheet";
import { CategoryManagementSheet } from "@/components/categories/CategoryManagementSheet";
import { CustomDatePicker } from "@/components/CustomDatePicker";
import { CurrencyInput } from "@/components/CurrencyInput";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { CardSelect } from "@/components/add/CardSelect";
import { BankSuggestions } from "@/components/add/BankSuggestions";
import { useLocalData } from "@/hooks/useLocalData";
import { localDataStore, type ExpenseDoc, type IncomeDoc } from "@/lib/store";
import { useExpenseForm } from "@/hooks/useExpenseForm";
import { useIncomeForm } from "@/hooks/useIncomeForm";
import { useDeleteWithUndo } from "@/hooks/useDeleteWithUndo";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";

/** Card badge: rejected rows always; unsent rows only while offline (online
 *  they deliver within moments, so a badge would just flicker). */
function cardStatus(
  syncStatus: "pending" | "synced" | "failed" | undefined,
  isOnline: boolean,
): "pending" | "failed" | undefined {
  if (syncStatus === "failed") return "failed";
  if (syncStatus === "pending" && !isOnline) return "pending";
  return undefined;
}

const capitalizeWords = (str: string) =>
  str
    .toLowerCase()
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

function AddTransactionContent() {
  const activeTab = useSearchParams().get("tab") === "income" ? "income" : "expense";
  const handleTabChange = (tab: "expense" | "income") => {
    if (activeTab === tab) return;
    const href = `/add?tab=${tab}`;
    if (window.spendlySmsPort) window.history.pushState(null, "", href);
    else window.history.replaceState(null, "", href);
  };

  const {
    form: expenseForm,
    setField: setExpenseField,
    handleDateChange: handleExpenseDateChange,
    handleSubmit: handleExpenseSubmit,
    isSubmitting: expenseSubmitting,
  } = useExpenseForm();

  const {
    form: incomeForm,
    setField: setIncomeField,
    handleDateChange: handleIncomeDateChange,
    handleSubmit: handleIncomeSubmit,
    isSubmitting: incomeSubmitting,
  } = useIncomeForm();

  const { deleteWithUndo: deleteExpense, filterPending: filterExpenses } =
    useDeleteWithUndo<ExpenseDoc>((id) => localDataStore.deleteExpense(id), "Expense");

  const { deleteWithUndo: deleteIncome, filterPending: filterIncomes } =
    useDeleteWithUndo<IncomeDoc>((id) => localDataStore.deleteIncome(id), "Income");

  const { categories, forValues, cards: localCards, expenses: localExpenses, income: localIncome } =
    useLocalData();

  const cards = useMemo(() => localCards.map(c => ({
    _id: c.cardId,
    name: c.cardName,
    isArchived: c.isArchived,
  })), [localCards]);

  const incomeCategories = useMemo(
    () => [...new Set([
      ...categories.filter(c => c.type === "income").map(c => c.name),
      ...localIncome.map(i => i.category),
    ].filter(name => name && name !== "Card Transfer"))],
    [categories, localIncome],
  );

  const {
    data: expenses,
    monthName: expenseMonth,
    year: expenseYear,
    goToPreviousMonth: prevExpMonth,
    goToNextMonth: nextExpMonth,
  } = useTimeFramedData(localExpenses);

  const {
    data: incomes,
    monthName: incomeMonth,
    year: incomeYear,
    goToPreviousMonth: prevIncMonth,
    goToNextMonth: nextIncMonth,
  } = useTimeFramedData(localIncome);

  const activeCards = useMemo(() => cards.filter(c => !c.isArchived), [cards]);

  const firstCardId = activeCards[0]?._id;
  useEffect(() => {
    if (firstCardId) {
      if (!expenseForm.cardId) setExpenseField("cardId", firstCardId);
      if (!incomeForm.cardId) setIncomeField("cardId", firstCardId);
    }
  }, [firstCardId, expenseForm.cardId, incomeForm.cardId, setExpenseField, setIncomeField]);

  const catSuggestions = useCallback(
    async (q: string) =>
      categories
        ?.filter((c) => c.type !== "income" && c.name !== "Card Transfer" && c.name.toLowerCase().includes(q.toLowerCase()))
        .map((c) => c.name) ?? [],
    [categories],
  );

  const createCategory = useCallback(async (name: string) => {
    try {
      await localDataStore.addCategory(name);
    } catch (e) {
      toast.error("Failed to create category.");
      console.error(e);
    }
  }, []);

  const createIncomeCategory = useCallback(async (name: string) => {
    try {
      await localDataStore.addCategory(name, "income");
    } catch (e) {
      toast.error("Failed to create income category.");
      console.error(e);
    }
  }, []);

  const forSuggestions = useCallback(
    async (q: string) =>
      forValues
        ?.filter((f) => f.value.toLowerCase().includes(q.toLowerCase()))
        .map((f) => f.value) ?? [],
    [forValues],
  );

  const createForValue = useCallback(async (value: string) => {
    try {
      await localDataStore.addForValue(value);
    } catch (e) {
      toast.error("Failed to add 'for' value.");
      console.error(e);
    }
  }, []);

  const incomeCatSuggestions = useCallback(
    async (q: string) =>
      incomeCategories.filter((c) => c.toLowerCase().includes(q.toLowerCase())),
    [incomeCategories],
  );

  const cardMap: Record<string, string> = {};
  cards.forEach((c) => {
    cardMap[c._id] = c.name;
  });

  const shownExpenses = filterExpenses(expenses);
  const shownIncomes = filterIncomes(incomes);

  const [editExpenseId, setEditExpenseId] = useState<Id<"expenses"> | null>(
    null,
  );
  const [editIncomeId, setEditIncomeId] = useState<Id<"income"> | null>(null);
  const [categorySheetType, setCategorySheetType] = useState<"expense" | "income" | null>(null);

  return (
    <div className="min-h-screen bg-surface-page">
      <AppHeader />
      <div className="max-w-lg mx-auto py-4 pt-[68px] pb-24">
        <Tabs
          tabs={[
            { id: "expense", label: "Expense" },
            { id: "income", label: "Income" },
          ]}
          activeTab={activeTab}
          onChange={handleTabChange}
        />
        <BankSuggestions
          key={activeTab}
          kind={activeTab}
          activeCards={activeCards}
          catSuggestions={activeTab === "income" ? incomeCatSuggestions : catSuggestions}
          createCategory={activeTab === "income" ? createIncomeCategory : createCategory}
          forSuggestions={forSuggestions}
          createForValue={createForValue}
          purchases={localExpenses}
          history={activeTab === "income" ? localIncome : localExpenses}
        />
        {activeTab === "expense" ? (
          <ExpenseTab
            form={expenseForm}
            setField={setExpenseField}
            onDateChange={handleExpenseDateChange}
            onSubmit={handleExpenseSubmit}
            isSubmitting={expenseSubmitting}
            activeCards={activeCards}
            catSuggestions={catSuggestions}
            createCategory={createCategory}
            forSuggestions={forSuggestions}
            createForValue={createForValue}
            expenses={shownExpenses}
            cardMap={cardMap}
            month={expenseMonth}
            year={expenseYear}
            onPrevMonth={prevExpMonth}
            onNextMonth={nextExpMonth}
            onDelete={deleteExpense}
            onEdit={(id) => setEditExpenseId(id as Id<"expenses">)}
            onManageCategories={() => setCategorySheetType("expense")}
          />
        ) : (
          <IncomeTab
            form={incomeForm}
            setField={setIncomeField}
            onDateChange={handleIncomeDateChange}
            onSubmit={handleIncomeSubmit}
            isSubmitting={incomeSubmitting}
            activeCards={activeCards}
            catSuggestions={incomeCatSuggestions}
            createIncomeCategory={createIncomeCategory}
            incomes={shownIncomes}
            cardMap={cardMap}
            month={incomeMonth}
            year={incomeYear}
            onPrevMonth={prevIncMonth}
            onNextMonth={nextIncMonth}
            onDelete={deleteIncome}
            onEdit={(id) => setEditIncomeId(id as Id<"income">)}
            onManageCategories={() => setCategorySheetType("income")}
          />
        )}
      </div>
      <BottomNav />
      <EditExpenseSheet
        expenseId={editExpenseId}
        open={editExpenseId !== null}
        onClose={() => setEditExpenseId(null)}
      />
      <EditIncomeSheet
        incomeId={editIncomeId}
        open={editIncomeId !== null}
        onClose={() => setEditIncomeId(null)}
      />
      <CategoryManagementSheet
        open={categorySheetType !== null}
        onClose={() => setCategorySheetType(null)}
        type={categorySheetType ?? "expense"}
      />
    </div>
  );
}

function ExpenseTab({
  form,
  setField,
  onDateChange,
  onSubmit,
  isSubmitting,
  activeCards,
  catSuggestions,
  createCategory,
  forSuggestions,
  createForValue,
  expenses,
  cardMap,
  month,
  year,
  onPrevMonth,
  onNextMonth,
  onDelete,
  onEdit,
  onManageCategories,
}: {
  form: { amount: string; title: string; category: string[]; for: string[]; date: Date; cardId: string };
  setField: (k: string, v: unknown) => void;
  onDateChange: (s: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting: boolean;
  activeCards: { _id: string; name: string }[];
  catSuggestions: (q: string) => Promise<string[]>;
  createCategory: (n: string) => Promise<void>;
  forSuggestions: (q: string) => Promise<string[]>;
  createForValue: (v: string) => Promise<void>;
  expenses: ExpenseDoc[];
  cardMap: Record<string, string>;
  month: string;
  year: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onDelete: (id: string) => void;
  onEdit: (id: string) => void;
  onManageCategories: () => void;
}) {
  const isOnline = useOnlineStatus();
  return (
    <div className="space-y-6 px-4">
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        <div className="mb-4">
          <h2 className="text-2xl font-medium text-ink-primary">Add New Expense</h2>
          <p className="mt-1 text-sm font-light leading-5 text-ink-secondary">
            Fill in the details below to track your expense
          </p>
        </div>
        <form onSubmit={onSubmit} className="space-y-4">
          <CurrencyInput
            value={form.amount}
            onChangeValue={(v) => setField("amount", v)}
            required
          />
          <Input
            type="text"
            value={form.title}
            onChange={(e) => setField("title", e.target.value)}
            placeholder="Add a title"
            icon={Type}
            required
          />
          <CardSelect
            value={form.cardId}
            cards={activeCards}
            onChange={(v) => setField("cardId", v)}
          />
          <SmartSelectInput
            icon={Tag}
            name="category"
            label="Categories *"
            multiple
            value={form.category}
            onChange={(v) => setField("category", v)}
            fetchSuggestions={catSuggestions}
            onCreateNew={createCategory}
            formatNewItem={capitalizeWords}
            placeholder="Choose category"
            rightIcon={
              <button
                type="button"
                onClick={onManageCategories}
                className="p-1.5 rounded-lg text-ink-tertiary hover:text-ink-primary hover:bg-surface-hover transition-colors"
                aria-label="Manage categories"
              >
                <Settings2 size={16} />
              </button>
            }
          />
          <SmartSelectInput
            icon={User}
            name="for"
            label="For (Optional)"
            multiple={false}
            value={form.for}
            onChange={(v) => setField("for", v)}
            fetchSuggestions={forSuggestions}
            onCreateNew={createForValue}
            formatNewItem={capitalizeWords}
            placeholder="Who is this for"
            rightText="Optional"
          />
          <CustomDatePicker
            label="Date *"
            value={format(form.date, "yyyy-MM-dd")}
            onChange={onDateChange}
          />
          <Button
            type="submit"
            className="w-full"
            disabled={isSubmitting || form.category.length === 0 || !form.cardId}
            loading={isSubmitting}
          >
            Add Expense
          </Button>
        </form>
      </motion.div>
      <div className="rounded-xl border border-border-subtle bg-surface-app p-4">
        <DateFilterHeader
          monthName={month}
          year={year}
          onPreviousMonth={onPrevMonth}
          onNextMonth={onNextMonth}
          subtitle="Expense History"
          variant="card"
        />
        {expenses.length > 0 ? (
          <div className="space-y-2 mt-4">
            {expenses.map((expense) => (
              <ExpenseCard
                key={expense._id}
                expense={expense}
                cardName={cardMap[expense.cardId!] || "Unknown Card"}
                onDelete={onDelete}
                onEdit={onEdit}
                status={cardStatus(expense.syncStatus, isOnline)}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-12">
            <Receipt className="mx-auto text-ink-tertiary mb-4" size={48} />
            <p className="text-ink-secondary">You have no expenses recorded for this month.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function IncomeTab({
  form,
  setField,
  onDateChange,
  onSubmit,
  isSubmitting,
  activeCards,
  catSuggestions,
  createIncomeCategory,
  incomes,
  cardMap,
  month,
  year,
  onPrevMonth,
  onNextMonth,
  onDelete,
  onEdit,
  onManageCategories,
}: {
  form: { amount: string; source: string; category: string[]; date: Date; cardId: string; notes: string };
  setField: (k: string, v: unknown) => void;
  onDateChange: (s: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting: boolean;
  activeCards: { _id: string; name: string }[];
  catSuggestions: (q: string) => Promise<string[]>;
  createIncomeCategory: (n: string) => Promise<void>;
  incomes: IncomeDoc[];
  cardMap: Record<string, string>;
  month: string;
  year: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onDelete: (id: string) => void;
  onEdit: (id: string) => void;
  onManageCategories: () => void;
}) {
  const isOnline = useOnlineStatus();
  return (
    <div className="space-y-6 px-4">
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        <div className="mb-4">
          <h2 className="text-2xl font-medium text-ink-primary">Add New Income</h2>
          <p className="mt-1 text-sm font-light leading-5 text-ink-secondary">
            Fill in the details below to track your income
          </p>
        </div>
        <form onSubmit={onSubmit} className="space-y-4">
          <CurrencyInput
            value={form.amount}
            onChangeValue={(v) => setField("amount", v)}
            required
          />
          <Input
            type="text"
            value={form.source}
            onChange={(e) => setField("source", e.target.value)}
            placeholder="Add a title"
            icon={Type}
            required
          />
          <CardSelect
            value={form.cardId}
            cards={activeCards}
            onChange={(v) => setField("cardId", v)}
          />
          <SmartSelectInput
            icon={Tag}
            name="category"
            label="Category *"
            multiple={false}
            value={form.category}
            onChange={(v) => setField("category", v)}
            fetchSuggestions={catSuggestions}
            onCreateNew={createIncomeCategory}
            formatNewItem={capitalizeWords}
            placeholder="Choose category"
            rightIcon={
              <button
                type="button"
                onClick={onManageCategories}
                className="p-1.5 rounded-lg text-ink-tertiary hover:text-ink-primary hover:bg-surface-hover transition-colors"
                aria-label="Manage categories"
              >
                <Settings2 size={16} />
              </button>
            }
          />
          <CustomDatePicker
            label="Date *"
            value={format(form.date, "yyyy-MM-dd")}
            onChange={onDateChange}
          />
          <div className="rounded-field border border-border-default bg-surface-field focus-within:shadow-focus-field transition-shadow">
            <div className="px-4 py-3">
              <textarea
                value={form.notes}
                onChange={(e) => setField("notes", e.target.value)}
                className={`w-full bg-transparent outline-none placeholder:text-ink-secondary resize-none min-h-[88px] text-sm ${form.notes ? "font-medium text-ink-primary" : "font-normal text-ink-primary"}`}
                placeholder="Notes (Optional)"
              />
            </div>
          </div>
          <Button
            type="submit"
            className="w-full"
            disabled={isSubmitting || form.category.length === 0 || !form.cardId}
            loading={isSubmitting}
          >
            Add Income
          </Button>
        </form>
      </motion.div>
      <div className="rounded-xl border border-border-subtle bg-surface-app p-4">
        <DateFilterHeader
          monthName={month}
          year={year}
          onPreviousMonth={onPrevMonth}
          onNextMonth={onNextMonth}
          subtitle="Income History"
          variant="card"
        />
        {incomes.length > 0 ? (
          <div className="space-y-2 mt-4">
            {incomes.map((income) => (
              <IncomeCard
                key={income._id}
                income={income}
                cardName={cardMap[income.cardId] || "Unknown Card"}
                onDelete={onDelete}
                onEdit={onEdit}
                status={cardStatus(income.syncStatus, isOnline)}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-12">
            <TrendingUp className="mx-auto text-ink-tertiary mb-4" size={48} />
            <p className="text-ink-secondary">You have no income recorded for this month.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AddTransactionPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-page" />}>
      <AddTransactionContent />
    </Suspense>
  );
}
