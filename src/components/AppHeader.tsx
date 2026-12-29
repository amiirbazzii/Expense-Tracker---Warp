"use client";

import { useI18n } from "@/i18n/useI18n";
import React, { useState } from "react";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { HeaderRow } from "@/components/HeaderRow";
import { ArrowLeft } from "lucide-react";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { appLink } from "@/lib/appNavigation";

import type { Label } from "@/i18n/messages";

const MAIN_PAGES: Record<string, Label> = {
  "/dashboard": "Report",
  "/investments": "Portfolio",
  "/add": "Add Transaction",
  "/settings": "Settings",
  "/expenses": "Add Transaction",
  "/income": "Add Transaction",
};

const SECONDARY_PAGES: Record<string, Label> = {
  "/loans": "Loans",
  "/cards": "Cards",
  "/expenses/edit": "Edit Expense",
  "/income/edit": "Edit Income",
  "/ask-ai": "Ask AI",
};

function SyncDot({ pathname }: { pathname: string }) {
  const { t } = useI18n();
  const status = useSyncStatus();
  const look = {
    synced: { className: "bg-sync-synced", title: t("Synced") },
    syncing: { className: "bg-sync-syncing", title: t("Syncing changes…") },
    offline: { className: "bg-sync-offline", title: t("Offline — changes are saved on this device") },
    attention: { className: "bg-sync-attention", title: t("Sync needs attention. View details in Settings") },
  }[status];

  const dot = (
    <span
      className={`block w-2 h-2 rounded-full transition-colors duration-500 ${look.className}`}
      title={look.title}
      aria-label={look.title}
      role="status"
    />
  );
  if (status !== "attention" || pathname === "/settings") return dot;
  return (
    <a {...appLink("/settings")} aria-label={look.title}
      className="flex h-11 w-11 -mx-4 items-center justify-center">
      {dot}
    </a>
  );
}

export function AppHeader({
  title: overrideTitle,
  right,
}: {
  title?: string;
  right?: React.ReactNode;
}) {
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();

  const isMain = pathname in MAIN_PAGES;
  const title = overrideTitle || t(MAIN_PAGES[pathname] ?? SECONDARY_PAGES[pathname] ?? "Home");
  const [logoError, setLogoError] = useState(false);
  const [usePngFallback, setUsePngFallback] = useState(false);

  if (isMain) {
    return (
      <HeaderRow
        left={
          <div className="flex items-center">
            {logoError ? (
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-accent text-accent-foreground text-sm font-semibold">
                S
              </div>
            ) : (
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg overflow-hidden bg-surface-raised">
                <Image
                  src={usePngFallback ? "/logo.png" : "/logo.webp"}
                  alt={t("Spendly Logo")}
                  width={24}
                  height={24}
                  priority
                  quality={100}
                  unoptimized
                  onError={() => {
                    if (!usePngFallback) {
                      // Try PNG fallback once if WebP fails
                      setUsePngFallback(true);
                    } else {
                      // If PNG also fails, show placeholder
                      setLogoError(true);
                    }
                  }}
                />
              </div>
            )}
            <h1 className="text-xl font-bold text-ink-primary pe-2">{title}</h1>
            <SyncDot pathname={pathname} />
          </div>
        }
        right={right}
      />
    );
  }

  // Internal pages: back icon + page name
  return (
    <HeaderRow
      left={
        <div className="flex items-center">
          <button
            onClick={() => router.back()}
            className="p-2 text-ink-secondary hover:text-ink-primary hover:bg-surface-hover rounded-full transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
            aria-label={t("Go back")}
            title={t("Go Back")}
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-xl font-bold text-ink-primary">{title}</h1>
        </div>
      }
      right={right}
    />
  );
}

export default AppHeader;
