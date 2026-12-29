"use client";

import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/contexts/SettingsContext";
import { WifiOff, Clock } from "lucide-react";

interface LastBackup {
  date: Date;
  expenseCount: number;
  incomeCount: number;
}

interface BackupBannerProps {
  isUsingOfflineData: boolean;
  hasOfflineBackup: boolean;
  isOnline: boolean;
  offlineBackupDate: Date | null;
  lastBackup: LastBackup | null;
  showLastBackup: boolean;
}

export function BackupBanner({
  isUsingOfflineData,
  hasOfflineBackup,
  isOnline,
  offlineBackupDate,
  lastBackup,
  showLastBackup,
}: BackupBannerProps) {
  const { formatDate, formatTime, t } = useI18n();
  const { settings } = useSettings();
  const calendar = settings?.calendar ?? "gregorian";
  return (
    <>
      {isUsingOfflineData && hasOfflineBackup && (
        <div className="p-3 bg-sync-syncing/10 border border-sync-syncing/30 rounded-lg">
          <div className="flex items-center space-x-2 text-sm text-sync-syncing font-medium">
            <WifiOff size={16} />
            <span>{t("Using Offline Backup Data")}</span>
          </div>
          {offlineBackupDate && (
            <div className="text-xs text-sync-syncing mt-1 ms-6">
              {t("Backup from: {date} at {time}", { date: formatDate(offlineBackupDate, calendar), time: formatTime(offlineBackupDate, true) })}
            </div>
          )}
          <div className="text-xs text-sync-syncing mt-2 ms-6">
            {t("⚠️ Note: Backup exports work offline. Dashboard requires online connection.")}
          </div>
        </div>
      )}

      {!isOnline && !hasOfflineBackup && (
        <div className="p-3 bg-danger-subtle border border-danger-subtle rounded-lg">
          <div className="flex items-center space-x-2 text-sm text-danger font-medium">
            <WifiOff size={16} />
            <span>{t("Offline - No Backup Available")}</span>
          </div>
          <div className="text-xs text-danger mt-1 ms-6">
            {t("Please create a backup when online to enable offline exports.")}
          </div>
        </div>
      )}

      {lastBackup && showLastBackup && (
        <div className="p-3 bg-surface-raised border border-border-subtle rounded-lg">
          <div className="flex items-center space-x-2 text-sm text-ink-secondary">
            <Clock size={16} />
            <span>
              {t("Last backup: {date} at {time}", { date: formatDate(lastBackup.date, calendar), time: formatTime(lastBackup.date, true) })}
            </span>
          </div>
          <div className="text-xs text-ink-tertiary mt-1 ms-6">
            {t("{expenses} expenses, {income} income", { expenses: lastBackup.expenseCount, income: lastBackup.incomeCount })}
          </div>
        </div>
      )}
    </>
  );
}
