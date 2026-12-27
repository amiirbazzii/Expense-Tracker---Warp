"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { readInbox, type BankInbox } from "@/components/add/bankInbox";

declare global {
  interface Window {
    spendlySmsPort?: MessagePort;
  }
}

// Add and Settings mount separately. Settings requests permission state only.
export function useBankMessages(mode: "open" | "status") {
  const user = useAuth().user?._id;
  const [port, setPort] = useState<MessagePort>();
  const [response, setResponse] = useState<BankInbox>();

  useEffect(() => {
    if (!/Android/i.test(navigator.userAgent)) return;
    const connect = () => setPort(window.spendlySmsPort);
    window.addEventListener("spendly:sms-ready", connect);
    connect();
    return () => window.removeEventListener("spendly:sms-ready", connect);
  }, []);

  useEffect(() => {
    if (!port || !user) return;
    const onMessage = (event: MessageEvent<string>) => {
      const next = readInbox(event.data, user);
      if (next && next.reviewId === undefined) setResponse(next);
    };
    port.addEventListener("message", onMessage);
    port.start();
    port.postMessage(JSON.stringify({ action: mode, user }));
    return () => {
      port.removeEventListener("message", onMessage);
      port.postMessage(JSON.stringify({ action: "close", user }));
    };
  }, [mode, port, user]);

  const send = (action: "settings" | "enable" | "disable" | "retry" | "alertsOn" | "alertsOff" | "alertSettings") => {
    port?.postMessage(JSON.stringify({ action, user }));
  };

  const markHandled = (ids: string[]) => {
    const payload = ids.length === 1 ? { id: ids[0] } : { ids };
    port?.postMessage(JSON.stringify({ action: "handled", user, ...payload }));
    const removed = new Set(ids);
    setResponse(prev => prev && prev.user === user ? {
      ...prev,
      rows: prev.rows.filter(row => !removed.has(row.id)),
      extraIncome: prev.extraIncome.filter(id => !removed.has(id)),
      extraExpenses: prev.extraExpenses.filter(id => !removed.has(id)),
    } : prev);
  };

  return { inbox: response?.user === user ? response : undefined, send, markHandled };
}
