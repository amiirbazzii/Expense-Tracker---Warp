"use client";

import { useI18n } from "@/i18n/useI18n";
import dynamic from "next/dynamic";
import React from "react";

// Lazy load heavy components
export const LazyChart = dynamic(() => import("react-chartjs-2").then((mod) => ({ default: mod.Chart })), {
  loading: () => <div className="h-64 bg-surface-sunken animate-pulse rounded-lg"></div>,
  ssr: false,
});

export const LazyToaster = dynamic(
  () =>
    import("sonner").then((mod) => {
      const SonnerToaster = mod.Toaster;
      return {
        default: function LocalizedToaster(props: React.ComponentProps<typeof SonnerToaster>) {
          const { dir, t } = useI18n();
          return (
            <SonnerToaster
              theme="system"
              dir={dir}
              containerAriaLabel={t("Notifications")}
              closeButton
              toastOptions={{
                closeButtonAriaLabel: t("Close"),
                classNames: { closeButton: "size-7! [&>svg]:size-4!" },
                className: "bg-surface-raised text-ink-primary border border-border-subtle shadow-card",
              }}
              {...props}
            />
          );
        },
      };
    }),
  {
    loading: () => null,
    ssr: false,
  },
);
