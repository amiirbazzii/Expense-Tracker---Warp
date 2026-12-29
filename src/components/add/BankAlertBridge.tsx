"use client";

import { useI18n } from "@/i18n/useI18n";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/contexts/SettingsContext";
import { useTransactionOptions } from "@/hooks/useTransactionOptions";
import { BankReviewSheet } from "./BankReview";
import { findTransfers, readInbox, type BankInbox, type BankRow } from "./bankInbox";

type Review = { inbox: BankInbox; row: BankRow };

// Mounted once by the Android layout. A tap works from any screen, without
// navigating away from the current draft or exposing SMS IDs in browser history.
export function BankAlertBridge() {
  const { user, loading, token } = useAuth();
  if (loading || (!user && token)) return null;
  return <BankAlertSession key={user?._id ?? "signed-out"} id={user?._id} />;
}

function BankAlertSession({ id }: { id?: string }) {
  const { t } = useI18n();
  const [queue, setQueue] = useState<Review[]>([]);

  useEffect(() => {
    let port: MessagePort | undefined;
    const receive = (event: MessageEvent<string>) => {
      if (!id) return;
      if (typeof event.data !== "string" || !event.data.includes('"reviewId"')) return;
      const inbox = readInbox(event.data, id);
      if (!inbox || inbox.reviewId === undefined) return;
      const row = inbox.rows.find(item => item.id === inbox.reviewId);
      if (inbox.status !== "ready" || !row) {
        toast(inbox.status === "ready" ? t("This transaction is no longer pending.") : t("Couldn’t open this bank message."));
        return;
      }
      // The same row may already be open from the Add page's suggestions.
      if (document.querySelector(`[data-bank-review="${row.id}"]`)) return;
      // Keep an in-progress form intact if the user taps another notification.
      setQueue(previous => previous.some(item => item.row.id === row.id)
        ? previous : [...previous, { inbox, row }].slice(0, 8));
    };
    const connect = () => {
      port = window.spendlySmsPort;
      if (!port) return;
      port.addEventListener("message", receive);
      port.start();
      port.postMessage(JSON.stringify(id ? { action: "session", user: id } : { action: "signedOut" }));
    };
    connect();
    window.addEventListener("spendly:sms-ready", connect);
    return () => {
      window.removeEventListener("spendly:sms-ready", connect);
      port?.removeEventListener("message", receive);
    };
  }, [id, t]);

  const current = queue[0];
  if (!id || !current) return null;
  const finish = (ids: string[] = []) => {
    if (ids.length) window.spendlySmsPort?.postMessage(JSON.stringify({ action: "handled", ids, user: id }));
    setQueue(previous => previous.filter(item => item !== current && !ids.includes(item.row.id)));
  };
  return <AlertReview key={current.row.id} {...current} finish={finish} />;
}

function AlertReview({ row, inbox, finish }: Review & { finish: (ids?: string[]) => void }) {
  const { settings, isLoading } = useSettings();
  const fields = useTransactionOptions();
  if (fields.isLoading || isLoading) return null;
  const income = row.kind === "income";
  const transfer = settings?.currency === "IRR"
    ? findTransfers(inbox.rows, fields.activeCards).get(row.id) : undefined;

  return (
    <BankReviewSheet row={row} transfer={transfer} activeCards={fields.activeCards}
      catSuggestions={income ? fields.incomeCatSuggestions : fields.catSuggestions}
      createCategory={income ? fields.createIncomeCategory : fields.createCategory}
      forSuggestions={fields.forSuggestions} createForValue={fields.createForValue}
      purchases={fields.localExpenses} history={income ? fields.localIncome : fields.localExpenses}
      onClose={() => finish()} onDone={finish} />
  );
}
