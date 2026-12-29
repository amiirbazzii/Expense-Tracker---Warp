import { useI18n } from "@/i18n/useI18n";
import React from 'react';

export interface FullScreenLoaderProps {
  message?: string;
}

export const FullScreenLoader: React.FC<FullScreenLoaderProps> = ({ message }) => {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-surface-page/80 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-3">
        <svg className="animate-spin text-ink-primary" width="40" height="40" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M21 12a9 9 0 1 1-6.219-8.56" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        <div className="text-ink-primary font-medium">{message ?? t("Loading...")}</div>
      </div>
    </div>
  );
};
