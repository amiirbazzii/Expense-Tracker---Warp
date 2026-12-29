"use client";

import { useI18n } from "@/i18n/useI18n";
import { translator } from "@/i18n/messages";
import { deviceLanguage } from "@/i18n/language";
import { useState } from "react";
import { toast } from "sonner";
import { localDataStore } from "@/lib/store";
import { localStorageManager } from "@/lib/storage/LocalStorageManager";
import { mutationQueue } from "@/lib/queue/MutationQueueManager";
import type { CardDoc } from "@/lib/store/LocalDataStore";

interface UseCardTransferResult {
  fromCard: string;
  setFromCard: (id: string) => void;
  toCard: string;
  setToCard: (id: string) => void;
  amount: string;
  setAmount: (val: string) => void;
  isTransferring: boolean;
  handleTransfer: (cards: CardDoc[], token: unknown) => Promise<void>;
  resetTransfer: () => void;
}

export function useCardTransfer(): UseCardTransferResult {
  const { errorText, t } = useI18n();
  const [fromCard, setFromCard] = useState("");
  const [toCard, setToCard] = useState("");
  const [amount, setAmount] = useState("");
  const [isTransferring, setIsTransferring] = useState(false);

  const resetTransfer = () => {
    setFromCard("");
    setToCard("");
    setAmount("");
  };

  const handleTransfer = async (cards: CardDoc[], token: unknown) => {
    if (!fromCard || !toCard || !amount) {
      toast.error(t("Please select both cards and enter an amount."));
      return;
    }

    if (fromCard === toCard) {
      toast.error(t("Source and destination cards cannot be the same."));
      return;
    }

    const transferAmount = parseFloat(amount);
    if (isNaN(transferAmount) || transferAmount <= 0) {
      toast.error(t("Please enter a valid amount to transfer."));
      return;
    }

    setIsTransferring(true);
    try {
      const fromCardName =
        cards.find((c) => c.cardId === fromCard)?.cardName || "Source";
      const toCardName =
        cards.find((c) => c.cardId === toCard)?.cardName || "Destination";
      await recordCardTransfer({
        fromCard, toCard, fromCardName, toCardName, amount: transferAmount, date: Date.now(), token,
      });
      toast.success(t("Transfer saved on this device."));
      resetTransfer();
    } catch (error: unknown) {
      const message =
        error && typeof error === "object" && "data" in error
          ? errorText((error as { data: string }).data)
          : t("The transfer could not be completed. Please try again.");
      toast.error(message);
    } finally {
      setIsTransferring(false);
    }
  };

  return {
    fromCard,
    setFromCard,
    toCard,
    setToCard,
    amount,
    setAmount,
    isTransferring,
    handleTransfer,
    resetTransfer,
  };
}

// One queue id covers the debit, credit and optional reportable fee.
export async function recordCardTransfer({
  fromCard, toCard, fromCardName, toCardName, amount, date, token, fee = 0,
}: {
  fromCard: string;
  toCard: string;
  fromCardName: string;
  toCardName: string;
  amount: number;
  fee?: number;
  date: number;
  token: unknown;
}) {
  if (!fromCard || !toCard || fromCard === toCard || !Number.isFinite(amount) ||
      amount <= 0 || !Number.isFinite(fee) || fee < 0) {
    throw new Error("Invalid transfer details.");
  }
  const expense = await localStorageManager.saveExpense({
    amount, title: `Transfer to ${toCardName}`, category: ["Card Transfer"],
    for: [], date, cardId: fromCard,
  });
  let incomeId: string | undefined;
  let feeId: string | undefined;
  try {
    const income = await localStorageManager.saveIncome({
      amount, source: `Transfer from ${fromCardName}`, category: "Card Transfer",
      date, cardId: toCard,
    });
    incomeId = income.id;
    if (fee > 0) {
      feeId = (await localStorageManager.saveExpense({
        amount: fee, title: "Transfer fee", category: ["Bank fees"], for: [], date, cardId: fromCard,
      })).id;
    }
    await mutationQueue.enqueue("transferFunds", {
      token, fromCardId: fromCard, toCardId: toCard, amount, date, fee,
      localExpenseId: expense.id, localIncomeId: incomeId,
      ...(feeId ? { localFeeExpenseId: feeId } : {}),
    });
  } catch (error) {
    await Promise.all([
      localStorageManager.deleteExpense(expense.id),
      incomeId && localStorageManager.deleteIncome(incomeId),
      feeId && localStorageManager.deleteExpense(feeId),
    ]);
    throw error;
  }
  // Once queued, a failed refresh must not invite a second transfer.
  try {
    await localDataStore.refresh();
  } catch {
    toast.error(translator(deviceLanguage()).t("Transfer saved. Reopen the app to see it."));
  }
}
