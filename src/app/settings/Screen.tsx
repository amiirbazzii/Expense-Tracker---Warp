"use client";

import { useI18n } from "@/i18n/useI18n";
import { motion } from "framer-motion";
import type { Label } from "@/i18n/messages";
import { LanguageSelect } from "@/components/LanguageSelect";
import { useAuth } from "@/contexts/AuthContext";
import { useOfflineFirst } from "@/providers/OfflineFirstProvider";
import { useSettings, Currency, Calendar } from "@/contexts/SettingsContext";
import { useTheme, ThemeMode } from "@/contexts/ThemeContext";

import { BottomNav } from "@/components/BottomNav";
import AppHeader from "@/components/AppHeader";
import { RecoveryCodeCard } from "@/components/RecoveryCodeCard";
import {
  LogOut,
  FileJson,
  FileSpreadsheet,
} from "lucide-react";
import { toast } from "sonner";
import { useDataBackup } from "@/hooks/useDataBackup";
import { useEffect, useState } from "react";

import { UserProfileSection } from "@/components/settings/UserProfileSection";

import { PreferenceSelect } from "@/components/settings/PreferenceSelect";
import { BackupBanner } from "@/components/settings/BackupBanner";
import { ExportButton } from "@/components/settings/ExportButton";
import { BankMessageSettings } from "@/components/settings/BankMessageSettings";
import { SettingsCard } from "@/components/settings/SettingsCard";
import { Button } from "@/components/Button";
import { useUpdateAvailable, applyUpdate } from "@/lib/pwa/updateState";
import { rejectionReason } from "@/lib/sync/rejectionReason";

/** Plain-language label for a queued action, for the sync-problems list. */
const ACTION_LABELS: Record<string, Label> = {
  "expenses:createExpense": "New expense",
  "expenses:updateExpense": "Expense edit",
  "expenses:deleteExpense": "Expense deletion",
  "income:createIncome": "New income",
  "income:updateIncome": "Income edit",
  "income:deleteIncome": "Income deletion",
  "cards:addCard": "New card",
  "cards:updateCard": "Card change",
  "cards:deleteCard": "Card deletion",
  "investments:record": "Portfolio update",
  "loans:createLoan": "New loan",
  "loans:updateLoan": "Loan edit",
  "loans:deleteLoan": "Loan deletion",
  "loans:payInstallment": "Installment payment",
  transferFunds: "Card transfer",
  "userSettings:update": "Preferences",
};

export default function SettingsPage() {
  const { errorText, language, t } = useI18n();
  const { user, logout } = useAuth();
  const {
    isOnline,
    pendingOperationsCount,
    failedMutations,
    retryFailedMutations,
    discardFailedMutations,
  } = useOfflineFirst();
  const {
    settings,
    updateSettings,
  } = useSettings();
  const { theme, setTheme } = useTheme();
  const {
    exportAsJSON,
    exportAsExcel,
    getLastBackupInfo,
    isExporting,
    isUsingOfflineData,
    hasOfflineBackup,
    offlineBackupDate,
  } = useDataBackup();
  const [lastBackup, setLastBackup] = useState<{
    date: Date;
    expenseCount: number;
    incomeCount: number;
  } | null>(null);

  // True once a new app version is installed and controlling the page; stays
  // available for the rest of this old-version session even if the toast is
  // dismissed, until the user reloads into the new build.
  const updateAvailable = useUpdateAvailable();

  useEffect(() => {
    const loadBackupInfo = async () => {
      const info = await getLastBackupInfo();
      setLastBackup(info);
    };
    loadBackupInfo();
  }, []);

  const handleLogout = async () => {
    // Signing out wipes this device's local data, including changes that have
    // not reached the server yet. Never do that silently.
    const unsent = pendingOperationsCount + failedMutations.length;
    if (unsent > 0) {
      const ok = window.confirm(
        t(unsent === 1
          ? "{count} change on this device has not been saved online yet. Logging out will discard it. Log out anyway?"
          : "{count} changes on this device have not been saved online yet. Logging out will discard them. Log out anyway?",
          { count: unsent }),
      );
      if (!ok) return;
    }
    try {
      await logout();
      toast.success(t("Logged out successfully"));
    } catch {
      toast.error(t("Failed to logout"));
    }
  };

  const THEME_OPTIONS = [
    { value: "system", label: t("System") },
    { value: "light", label: t("Light") },
    { value: "dark", label: t("Dark") },
  ] as const;

  const CURRENCY_OPTIONS = [
    { value: "USD", label: "USD" },
    { value: "EUR", label: "EUR" },
    { value: "GBP", label: "GBP" },
    { value: "IRR", label: language === "fa" ? t("Toman") : "IRR" },
  ] as const;

  const CALENDAR_OPTIONS = [
    { value: "gregorian", label: t("gregorian") },
    { value: "jalali", label: t("jalali") },
  ] as const;

  return (
    <div className="min-h-screen bg-surface-page">
      <AppHeader />

      <div className="max-w-md mx-auto px-6 pt-[92px] pb-28">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col gap-3 items-center"
        >
          {/* Profile Container */}
          <UserProfileSection username={user?.username} />



          {/* Sync problems: mutations the server rejected. The rows they
              wrote are still on this device, flagged as failed, until the
              user retries or discards them. */}
          {failedMutations.length > 0 && (
            <SettingsCard title={t("Needs attention")}>
              <div className="px-4 py-2 flex flex-col gap-3">
                <ul className="flex flex-col gap-3">
                  {failedMutations.map((m) => (
                    <li key={m.id} className="text-sm leading-5">
                      <p className="font-medium text-ink-primary">
                        {m.action === "transferFunds" && m.payload?.fee > 0
                          ? t("Card transfer and fee") : t(ACTION_LABELS[m.action] ?? "Change")}
                      </p>
                      <p className="mt-1 text-ink-secondary">{errorText(rejectionReason(m), t("This change could not sync. Retry in a moment."))}</p>
                    </li>
                  ))}
                </ul>
                <p className="text-xs leading-5 text-ink-secondary">
                  {failedMutations.length === 1
                    ? t("Retry sends this change again. Discard removes the unsynced change from this device.")
                    : t("Retry sends all {count} changes again. Discard removes all of them from this device.", { count: failedMutations.length })}
                </p>
                <div className="flex gap-2">
                  <Button
                    size="small"
                    onClick={async () => {
                      await retryFailedMutations();
                      toast.success(t("Retrying rejected changes"));
                    }}
                  >
                    {t("Retry")}
                  </Button>
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={async () => {
                      await discardFailedMutations();
                      toast.success(t("Rejected changes discarded"));
                    }}
                  >
                    {t("Discard")}
                  </Button>
                </div>
              </div>
            </SettingsCard>
          )}

          {/* Preferences Card */}
          <SettingsCard title={t("Preferences")}>
            <LanguageSelect />
            <div className="w-full border-t border-border-subtle my-1" />

            {/* Theme Preference */}
            <PreferenceSelect
              label={t("Theme")}
              value={theme}
              onChange={(value) => {
                setTheme(value as ThemeMode);
                toast.success(t("Theme set to {theme}", { theme: THEME_OPTIONS.find(o => o.value === value)!.label }));
              }}
              options={[...THEME_OPTIONS]}
            />

            {/* Divider */}
            <div className="w-full border-t border-border-subtle my-1" />

            {/* Currency Preference */}
            <PreferenceSelect
              label={t("Currency")}
              value={settings?.currency || "USD"}
              onChange={async (value) => {
                await updateSettings({ currency: value as Currency });
                toast.success(t("Currency updated"));
              }}
              options={[...CURRENCY_OPTIONS]}
            />

            {/* Divider */}
            <div className="w-full border-t border-border-subtle my-1" />

            {/* Calendar Preference */}
            <PreferenceSelect
              label={t("Calendar System")}
              value={settings?.calendar || "gregorian"}
              onChange={async (value) => {
                await updateSettings({ calendar: value as Calendar });
                toast.success(t("Calendar updated"));
              }}
              options={[...CALENDAR_OPTIONS]}
            />
          </SettingsCard>

          <BankMessageSettings />

          {/* Security Section (RecoveryCodeCard handles its own container now) */}
          <RecoveryCodeCard />

          {/* Data Backup & Export Card */}
          <SettingsCard title={t("Data Backup & Export")}>
            {/* Backup Banner if active */}
            <div className="px-4 py-1">
              <BackupBanner
                isUsingOfflineData={isUsingOfflineData}
                hasOfflineBackup={hasOfflineBackup}
                isOnline={isOnline}
                offlineBackupDate={offlineBackupDate || null}
                lastBackup={lastBackup}
                showLastBackup={!isUsingOfflineData}
              />
            </div>

            {/* Export as JSON */}
            <ExportButton
              icon={FileJson}
              onClick={exportAsJSON}
              disabled={isExporting}
              title={t("Export as JSON")}
              description={t("Download complete backup file")}
            />

            {/* Divider */}
            <div className="w-full border-t border-border-subtle my-1" />

            {/* Export as Excel */}
            <ExportButton
              icon={FileSpreadsheet}
              onClick={exportAsExcel}
              disabled={isExporting}
              title={t("Export as Excel")}
              description={t("Spreadsheet format for analysis")}
            />
          </SettingsCard>

          {/* Actions Card */}
          <SettingsCard title={t("Actions")}>
            {/* Logout Row */}
            <div className="w-full flex items-center justify-between px-4 py-2">
              <p className="font-medium text-[16px] text-ink-primary">{t("Logout")}</p>

              <button
                onClick={handleLogout}
                type="button"
                className="border-2 border-danger-border bg-danger-surface text-ink-primary p-[10px] rounded-[12px] shadow-neumo hover:bg-danger-active hover:border-danger-active-border disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center shrink-0 w-10 h-10 cursor-pointer"
                aria-label={t("Logout")}
              >
                <LogOut size={16} className="text-ink-primary" />
              </button>
            </div>
          </SettingsCard>

          {/* App Version */}
          <p className="text-center text-xs text-ink-secondary mt-4">
            v{process.env.NEXT_PUBLIC_APP_VERSION || "0.1.4"}
            {updateAvailable && (
              <>
                {" · "}
                <button
                  type="button"
                  onClick={applyUpdate}
                  className="text-ink-link underline underline-offset-2 hover:text-ink-link-hover cursor-pointer"
                >
                  {t("Update")}
                </button>
              </>
            )}
          </p>
        </motion.div>
      </div>

      <BottomNav />
    </div>
  );
}
