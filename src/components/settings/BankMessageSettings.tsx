"use client";

import { useBankMessages } from "@/hooks/useBankMessages";
import { PreferenceSelect } from "./PreferenceSelect";
import { SettingsCard } from "./SettingsCard";

export function BankMessageSettings() {
  const { inbox, send } = useBankMessages("status");
  if (!inbox) return null;
  const { status } = inbox;
  const denied = status === "denied";
  const failed = status === "error";

  return (
    <SettingsCard title="Bank messages">
      <PreferenceSelect
        label="Suggestions"
        value={status === "off" ? "off" : "on"}
        onChange={value => send(value === "on" ? "enable" : "disable")}
        options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]}
      />
      <div className="px-4 pb-2 text-sm leading-5 text-ink-secondary">
        {denied || failed ? (
          <>
            <p role="status">{denied ? "SMS access is blocked." : "Spendly couldn’t read bank messages."}</p>
            <button type="button" className="min-h-11 font-medium text-ink-link"
              onClick={() => send(denied ? "settings" : "retry")}>
              {denied ? "Allow SMS in Android settings" : "Retry reading bank messages"}
            </button>
          </>
        ) : (
          <p>Suggest expenses and income from the last 30 days of SMS. Messages stay on this phone.</p>
        )}
        <details className="mt-2">
          <summary className="cursor-pointer py-1 font-medium text-ink-primary">How it works</summary>
          <p className="mt-1">
            Only transactions you save sync. For better card matches, include the bank name and last four
            digits in each card name. Past titles and income sources help suggest categories.
            You can revoke SMS access in Android settings.
          </p>
        </details>
      </div>
    </SettingsCard>
  );
}
