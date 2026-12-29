"use client";

import { useI18n } from "@/i18n/useI18n";
import { BellRing, ChevronRight } from "lucide-react";
import { useBankMessages } from "@/hooks/useBankMessages";
import { PreferenceSelect } from "./PreferenceSelect";
import { SettingsCard } from "./SettingsCard";

export function BankMessageSettings() {
  const { t } = useI18n();
  const { inbox, send } = useBankMessages("status");
  if (!inbox) return null;
  const { status, alerts } = inbox;
  const denied = status === "denied";
  const failed = status === "error";

  return (
    <SettingsCard title={t("Bank messages")}>
      <PreferenceSelect
        label={t("Suggestions")}
        value={status === "off" ? "off" : "on"}
        onChange={value => send(value === "on" ? "enable" : "disable")}
        options={[{ value: "on", label: t("On") }, { value: "off", label: t("Off") }]}
      />
      {alerts && (status === "ready" || failed) && (
        <div className="mx-4 mb-3 mt-1 rounded-2xl border border-border-subtle bg-surface-raised p-3">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-hover">
              <BellRing className="text-ink-primary" size={20} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-ink-primary">{t("Transaction alerts")}</h3>
              <p className="mt-0.5 text-xs text-ink-secondary">{t("New bank messages only")}</p>
            </div>
            <button type="button" role="switch" aria-label={t("Transaction alerts")}
              aria-checked={alerts !== "off"} onClick={() => send(alerts === "off" ? "alertsOn" : "alertsOff")}
              className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-full focus-visible:outline-2">
              <span className={`flex h-7 w-12 items-center rounded-full p-1 ${alerts === "off"
                ? "justify-start bg-border-strong" : "justify-end bg-accent"}`}>
                <span className={`size-5 rounded-full shadow-sm ${alerts === "off" ? "bg-white" : "bg-accent-foreground"}`} />
              </span>
            </button>
          </div>
          {alerts === "blocked" ? (
            <button type="button" className="mt-2 flex min-h-11 w-full items-center justify-between text-start text-sm font-medium text-ink-link"
              onClick={() => send("alertSettings")}>
              {t("Allow access in Android settings")} <ChevronRight size={16} />
            </button>
          ) : (
            <p className="mt-2.5 text-xs leading-5 text-ink-secondary">
              {t("Tap an alert to review the transaction before saving. Android settings control what appears on your lock screen.")}
            </p>
          )}
        </div>
      )}
      <div className="px-4 pb-2 text-sm leading-5 text-ink-secondary">
        {denied || failed ? (
          <>
            <p role="status">{denied ? t("SMS access is blocked.") : t("Spendly couldn’t read bank messages.")}</p>
            <button type="button" className="min-h-11 font-medium text-ink-link"
              onClick={() => send(denied ? "settings" : "retry")}>
              {denied ? t("Allow SMS in Android settings") : t("Retry reading bank messages")}
            </button>
          </>
        ) : (
          <p>{t("Suggest expenses and income from the last 30 days of SMS. Messages stay on this phone.")}</p>
        )}
        <details className="mt-2">
          <summary className="cursor-pointer py-1 font-medium text-ink-primary">{t("How it works")}</summary>
          <p className="mt-1">
            {t("Only transactions you save sync. For better card matches, include the bank name and last four digits in each card name. Past titles and income sources help suggest categories. You can revoke SMS access in Android settings.")}
          </p>
        </details>
      </div>
    </SettingsCard>
  );
}
